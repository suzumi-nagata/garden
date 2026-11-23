import {
  escapeYamlDoubleQuoted,
  normalizeTitle,
  padNumber,
  slugify,
  unique,
  yamlScalar,
} from "./text"

export interface GenerateEntryInput {
  number: number
  title: string
  phase: string
  timeline: string
  subject: string
  alignment: string
  mana: string
  vessel: string
  familiar: string
  opener: string
  signoff: string
  postscript: string
  body: string
  theme: string
  tags: string[]
  folderName: string
}

export interface GeneratedEntry {
  fileName: string
  slug: string
  fullTitle: string
  content: string
}

export function generateEntry(input: GenerateEntryInput): GeneratedEntry {
  const padded = padNumber(input.number)
  const bareTitle = normalizeTitle(input.title)
  const fullTitle = `${padded} - ${bareTitle}`
  const slug = slugify(bareTitle)
  const fileName = `${padded}-${slug}.md`

  const header: Array<[string, string]> = [
    ["📜 Entry", padded],
    ["🌙 Phase", input.phase.trim() || "-"],
  ]
  if (input.subject.trim()) header.push(["🔮 Subject", input.subject.trim()])
  header.push(["⏳ Timeline", input.timeline.trim() || "-"])
  header.push(["🧭 Alignment", input.alignment.trim() || "-"])
  header.push(["🔋 Mana Level", input.mana.trim() || "-"])
  header.push(["🩹 Vessel Status", input.vessel.trim() || "-"])
  if (input.familiar.trim()) header.push(["🐈 Familiar Duty", input.familiar.trim()])

  const headerBlock = header.map(([rune, value]) => `> **[ ${rune} ]** ${value}`).join("\n>\n")

  let body = input.body.trim() || "[Write the entry here.]"
  if (input.opener.trim()) body = `${input.opener.trim()}\n\n${body}`

  const signoff = input.signoff.trim() || "Until the next casting,"
  const postscript = input.postscript.trim()

  const tags = unique(["grimoire", ...input.tags].filter(Boolean))
  const tagLines = tags.map((tag) => `  - ${yamlScalar(tag)}`)

  const lines = [
    "---",
    `title: "${escapeYamlDoubleQuoted(fullTitle)}"`,
    `theme: ${yamlScalar(input.theme || "witch")}`,
    "tags:",
    ...tagLines,
    "---",
    "",
    headerBlock,
    "",
    body,
    "",
    `_${signoff}_`,
    "",
    "Zumi",
  ]

  if (postscript) lines.push("", postscript)
  lines.push("", `_Return to [[${input.folderName}/index|the Grimoire]]._`, "")

  return {
    fileName,
    slug,
    fullTitle,
    content: lines.join("\n"),
  }
}
