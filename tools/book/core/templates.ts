import fs from "node:fs/promises"
import path from "node:path"
import matter from "gray-matter"
import { headerValue, parseHeaderFields, splitSuggestions } from "./text"
import type { Draft, Issue, Phrase, Phrasebook, Template } from "./types"

const FALLBACK_PHASES = [
  "Seeking the Oracle",
  "Sending the Raven",
  "The Waiting Vigil",
  "Gathering the Reagents",
  "The Circle Nears",
  "Entering the Circle",
  "The Great Becoming",
  "Awakening the Familiar",
  "Healing Potion Update",
  "The New Normal",
]

const FALLBACK_OPENERS = [
  "To the Keepers of this Tome:",
  "Notes from the Apothecary:",
  "Gathering the Reagents:",
  "Entering the Circle:",
  "Healing Potion Update, Day [X]:",
  "From the Recovery Cauldron:",
]

const FALLBACK_SIGNOFFS = [
  "Yours in becoming,",
  "Yours in blooming,",
  "Until the next casting,",
  "By wand and word,",
  "Keep your wards up,",
  "Resting the vessel,",
  "Wands down,",
]

const FALLBACK_POSTSCRIPTS = ["P.S. [Cat name] is currently guarding the spellbook."]

const TEMPLATE_ORDER = ["entry", "pre-op", "ritual", "recovery"]

const TEMPLATE_LABELS: Record<string, string> = {
  entry: "Generic entry",
  "pre-op": "Pre-op",
  ritual: "Surgery day",
  recovery: "Recovery",
}

const OPENER_PREFERENCE: Record<string, string> = {
  entry: "To the Keepers of this Tome:",
  "pre-op": "Gathering the Reagents:",
  recovery: "From the Recovery Cauldron:",
  ritual: "Entering the Circle:",
}

const OPENER_GROUP: Record<string, string> = {
  entry: "Everyday",
  "pre-op": "Pre-op",
  recovery: "Post-op",
  ritual: "Surgery and hospital",
}

export interface LoadTemplatesOptions {
  root: string
  templatePaths: string[]
  phrasebookPath?: string
}

export interface LoadTemplatesResult {
  templates: Template[]
  phrasebook: Phrasebook
  phrasebookPath: string | null
  issues: Issue[]
}

export async function loadTemplates(options: LoadTemplatesOptions): Promise<LoadTemplatesResult> {
  const issues: Issue[] = []
  const files = await expandTemplatePaths(options.root, options.templatePaths, issues)
  const templates: Template[] = []

  for (const file of files) {
    const raw = await fs.readFile(file, "utf8")
    if (!raw.includes("📜 Entry")) continue
    try {
      templates.push(parseTemplate(raw, file))
    } catch (error) {
      issues.push({
        level: "error",
        message: `Could not parse template ${path.relative(options.root, file)}: ${errorMessage(error)}`,
      })
    }
  }

  templates.sort((a, b) => {
    const rank = (name: string) => {
      const index = TEMPLATE_ORDER.indexOf(name)
      return index === -1 ? TEMPLATE_ORDER.length : index
    }
    return rank(a.name) - rank(b.name) || a.name.localeCompare(b.name)
  })

  if (templates.length === 0) {
    issues.push({
      level: "error",
      message: "No grimoire templates found. Pass --templates <dir> or one or more template files.",
    })
  }

  const phrasebookPath = await findPhrasebookPath(options, files)
  let phrasebook = fallbackPhrasebook(templates)

  if (phrasebookPath) {
    try {
      const raw = await fs.readFile(phrasebookPath, "utf8")
      const parsed = parsePhrasebook(raw)
      phrasebook = mergePhrasebooks(phrasebook, parsed)
    } catch (error) {
      issues.push({
        level: "warning",
        message: `Could not read phrasebook ${path.relative(options.root, phrasebookPath)}: ${errorMessage(error)}`,
      })
    }
  }

  for (const template of templates) {
    template.defaults.phase = matchPhase(template.defaults.phase, phrasebook.phases)
    template.defaults.opener = pickDefaultOpener(template, phrasebook)
    if (!template.defaults.signoff) {
      template.defaults.signoff = pickDefaultSignoff(template, phrasebook)
    }
  }

  return { templates, phrasebook, phrasebookPath, issues }
}

export function parseTemplate(raw: string, filePath: string): Template {
  const parsed = matter(raw)
  const data = parsed.data as Record<string, unknown>
  const fields = parseHeaderFields(parsed.content)
  if (!fields.some((field) => field.rune.includes("Entry"))) {
    throw new Error("missing the 📜 Entry header")
  }

  const lines = parsed.content.split(/\r?\n/)
  let lastHeaderLine = -1
  for (let index = 0; index < lines.length; index += 1) {
    if (/^>\s*\*\*\[/.test(lines[index])) lastHeaderLine = index
  }
  if (lastHeaderLine === -1) throw new Error("missing the Alchemist's Log header")

  const restLines = lines.slice(lastHeaderLine + 1)
  while (restLines.length > 0 && (restLines[0].trim() === "" || /^>\s*$/.test(restLines[0]))) {
    restLines.shift()
  }
  const rest = restLines.join("\n").trim()

  const hiddenBlocks = [...rest.matchAll(/%%([\s\S]*?)%%/g)].map((match) => match[1])
  const visible = rest.replace(/%%[\s\S]*?%%/g, "").trim()
  const visibleLines = visible.split(/\r?\n/)

  let signoffIndex = -1
  let signoff = ""
  for (let index = visibleLines.length - 1; index >= 0; index -= 1) {
    const line = visibleLines[index].trim()
    if (!line) continue
    if (/^_Return to /.test(line)) continue
    if (/^_.+_$/.test(line)) {
      signoffIndex = index
      signoff = line.slice(1, -1).trim()
      break
    }
  }

  let body = visibleLines
    .slice(0, signoffIndex === -1 ? visibleLines.length : signoffIndex)
    .join("\n")
    .trim()
  if (!body || /^Write the entry here/i.test(body)) body = "[Write the entry here.]"

  const returnLink = visibleLines.find((line) => /^_Return to /.test(line.trim()))?.trim() ?? ""

  const palette = {
    openers: [] as string[],
    signoffs: [] as string[],
    postscripts: [] as string[],
  }
  for (const block of hiddenBlocks) {
    const openers = /^Openers:\s*(.*)$/m.exec(block)
    if (openers) {
      palette.openers.push(
        ...openers[1]
          .split("·")
          .map((part) => part.trim())
          .filter(Boolean),
      )
    }
    const signoffs = /^Sign-offs:\s*(.*)$/m.exec(block)
    if (signoffs) {
      palette.signoffs.push(
        ...signoffs[1]
          .split("·")
          .map((part) => part.trim())
          .filter(Boolean),
      )
    }
    for (const line of block.split(/\r?\n/)) {
      if (/^P\.S\./.test(line.trim())) palette.postscripts.push(line.trim())
    }
  }

  const name = path
    .basename(filePath, ".md")
    .replace(/^grimoire-/, "")
    .replace(/^grimoire$/, "entry")

  const phaseValue = headerValue(fields, "🌙 Phase")
  const signoffValue = signoff || "Until the next casting,"

  return {
    path: filePath,
    name,
    label: TEMPLATE_LABELS[name] ?? name.replace(/-/g, " "),
    header: fields,
    body,
    signoff: signoffValue,
    returnLink,
    theme: typeof data.theme === "string" ? data.theme.trim() || "witch" : "witch",
    tags: Array.isArray(data.tags)
      ? (data.tags as unknown[]).filter((tag): tag is string => typeof tag === "string")
      : [],
    palette: {
      openers: [...new Set(palette.openers)],
      signoffs: [...new Set(palette.signoffs)],
      postscripts: [...new Set(palette.postscripts)],
    },
    defaults: {
      phase: phaseValue === "-" ? "" : phaseValue,
      timeline: splitSuggestions(headerValue(fields, "⏳ Timeline")),
      alignment: splitSuggestions(headerValue(fields, "🧭 Alignment")),
      mana: splitSuggestions(headerValue(fields, "🔋 Mana Level")),
      vessel: splitSuggestions(headerValue(fields, "🩹 Vessel Status")),
      familiar: splitSuggestions(headerValue(fields, "🐈 Familiar Duty")),
      opener: "",
      signoff: signoffValue,
    },
  }
}

export function parsePhrasebook(raw: string): Phrasebook {
  const content = matter(raw).content
  const phasebook: Phrasebook = {
    phases: [],
    openers: [],
    signoffs: [],
    postscripts: [],
  }

  let section = ""
  let group = "General"

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim()
    const h2 = /^##\s+(.+)$/.exec(line)
    if (h2) {
      section = h2[1].trim().toLowerCase()
      group = "General"
      continue
    }
    const h3 = /^###\s+(.+)$/.exec(line)
    if (h3) {
      group = h3[1].trim()
      continue
    }

    if (section.startsWith("phase ladder")) {
      const numbered = /^\d+\.\s+\*\*(.+?)\*\*/.exec(line)
      if (numbered) phasebook.phases.push(numbered[1].trim())
      continue
    }

    const bullet = /^[-*]\s+(.+)$/.exec(line)
    if (!bullet) continue
    const text = bullet[1].trim()

    if (section.startsWith("prose openers")) {
      const bold = /\*\*(.+?)\*\*/.exec(text)
      if (bold) phasebook.openers.push({ group, text: bold[1].trim() })
    } else if (section.startsWith("sign-offs")) {
      const bold = /\*\*(.+?)\*\*/.exec(text)
      if (bold) phasebook.signoffs.push({ group, text: bold[1].trim() })
    } else if (section.startsWith("postscripts")) {
      const bold = /\*\*(.+?)\*\*/.exec(text)
      phasebook.postscripts.push((bold ? bold[1] : text).trim())
    }
  }

  return {
    phases: [...new Set(phasebook.phases)],
    openers: dedupePhrases(phasebook.openers),
    signoffs: dedupePhrases(phasebook.signoffs),
    postscripts: [...new Set(phasebook.postscripts)],
  }
}

export function fallbackPhrasebook(templates: Template[]): Phrasebook {
  const paletteOpeners = templates.flatMap((template) => template.palette.openers)
  const paletteSignoffs = templates.flatMap((template) => template.palette.signoffs)
  const palettePostscripts = templates.flatMap((template) => template.palette.postscripts)

  const openers = paletteOpeners.length > 0 ? paletteOpeners : FALLBACK_OPENERS
  const signoffs = paletteSignoffs.length > 0 ? paletteSignoffs : FALLBACK_SIGNOFFS
  const postscripts = palettePostscripts.length > 0 ? palettePostscripts : FALLBACK_POSTSCRIPTS

  return {
    phases: FALLBACK_PHASES,
    openers: [...new Set(openers)].map((text) => ({ group: "Template palette", text })),
    signoffs: [...new Set(signoffs)].map((text) => ({ group: "Template palette", text })),
    postscripts: [...new Set(postscripts)],
  }
}

function mergePhrasebooks(base: Phrasebook, parsed: Phrasebook): Phrasebook {
  return {
    phases: parsed.phases.length > 0 ? parsed.phases : base.phases,
    openers: parsed.openers.length > 0 ? parsed.openers : base.openers,
    signoffs: parsed.signoffs.length > 0 ? parsed.signoffs : base.signoffs,
    postscripts: parsed.postscripts.length > 0 ? parsed.postscripts : base.postscripts,
  }
}

function dedupePhrases(phrases: Phrase[]): Phrase[] {
  const seen = new Set<string>()
  const result: Phrase[] = []
  for (const phrase of phrases) {
    const key = `${phrase.group}\u0000${phrase.text}`
    if (seen.has(key)) continue
    seen.add(key)
    result.push(phrase)
  }
  return result
}

function matchPhase(value: string, phases: string[]): string {
  if (!value || value === "-") return ""
  const exact = phases.find((phase) => phase.toLowerCase() === value.toLowerCase())
  if (exact) return exact
  const prefix = phases.find((phase) => value.toLowerCase().startsWith(phase.toLowerCase()))
  return prefix ?? value
}

function pickDefaultOpener(template: Template, phrasebook: Phrasebook): string {
  const preferred = OPENER_PREFERENCE[template.name]
  if (preferred && phrasebook.openers.some((opener) => opener.text === preferred)) {
    return preferred
  }
  const group = OPENER_GROUP[template.name]
  if (group) {
    const match = phrasebook.openers.find((opener) => opener.group === group)
    if (match) return match.text
  }
  return phrasebook.openers[0]?.text ?? ""
}

function pickDefaultSignoff(template: Template, phrasebook: Phrasebook): string {
  const group = OPENER_GROUP[template.name]
  if (group) {
    const match = phrasebook.signoffs.find((signoff) => signoff.group === group)
    if (match) return match.text
  }
  return phrasebook.signoffs[0]?.text ?? ""
}

export function templateDefaults(
  template: Template,
  phrasebook: Phrasebook,
): Pick<
  Draft,
  | "phase"
  | "timeline"
  | "subject"
  | "alignment"
  | "mana"
  | "vessel"
  | "familiar"
  | "opener"
  | "signoff"
  | "postscript"
> {
  const group = OPENER_GROUP[template.name]
  const opener =
    template.defaults.opener ||
    phrasebook.openers.find((phrase) => phrase.group === group)?.text ||
    ""
  const signoff =
    template.defaults.signoff ||
    phrasebook.signoffs.find((phrase) => phrase.group === group)?.text ||
    ""
  return {
    phase: template.defaults.phase,
    timeline: template.defaults.timeline[0] ?? "",
    subject: "",
    alignment: "",
    mana: template.defaults.mana[0] ?? "",
    vessel: template.defaults.vessel[0] ?? "",
    familiar: "",
    opener,
    signoff,
    postscript: "",
  }
}

async function expandTemplatePaths(
  root: string,
  inputs: string[],
  issues: Issue[],
): Promise<string[]> {
  const files = new Set<string>()

  for (const input of inputs) {
    const fullPath = path.isAbsolute(input) ? input : path.resolve(root, input)
    let stat
    try {
      stat = await fs.stat(fullPath)
    } catch {
      issues.push({
        level: "warning",
        message: `Template path not found: ${input}`,
      })
      continue
    }

    if (stat.isDirectory()) {
      const entries = await fs.readdir(fullPath, { withFileTypes: true })
      for (const entry of entries) {
        if (!entry.isFile() || !entry.name.endsWith(".md")) continue
        if (entry.name === "grimoire-phrasebook.md" || entry.name === "README.md") continue
        files.add(path.join(fullPath, entry.name))
      }
    } else if (stat.isFile()) {
      files.add(fullPath)
    }
  }

  return [...files].sort((a, b) => a.localeCompare(b))
}

async function findPhrasebookPath(
  options: LoadTemplatesOptions,
  templateFiles: string[],
): Promise<string | null> {
  if (options.phrasebookPath) {
    return path.isAbsolute(options.phrasebookPath)
      ? options.phrasebookPath
      : path.resolve(options.root, options.phrasebookPath)
  }

  const candidates = new Set<string>()
  for (const file of templateFiles) {
    candidates.add(path.join(path.dirname(file), "grimoire-phrasebook.md"))
  }
  candidates.add(path.resolve(options.root, "content", "templates", "grimoire-phrasebook.md"))

  for (const candidate of candidates) {
    try {
      const stat = await fs.stat(candidate)
      if (stat.isFile()) return candidate
    } catch {
      // keep looking
    }
  }
  return null
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
