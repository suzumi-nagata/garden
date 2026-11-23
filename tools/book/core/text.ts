import type { HeaderField } from "./types"

export function padNumber(value: number): string {
  return String(value).padStart(3, "0")
}

export function leadingNumber(text: string): number | null {
  const match = /^\s*(\d+)\s*[-–—]\s*/.exec(text)
  if (!match) return null
  const value = Number.parseInt(match[1], 10)
  return Number.isFinite(value) ? value : null
}

export function stripLeadingNumber(text: string): string {
  return text.replace(/^\s*\d+\s*[-–—]\s*/, "").trim()
}

export function normalizeTitle(title: string): string {
  return stripLeadingNumber(title) || "Untitled"
}

export function formatTitle(number: number, title: string): string {
  return `${padNumber(number)} - ${normalizeTitle(title)}`
}

export function parseEntryNumber(content: string): number | null {
  const match = /^>\s*\*\*\[\s*📜\s*Entry\s*\]\*\*\s*(\d+)\s*$/m.exec(content)
  if (!match) return null
  const value = Number.parseInt(match[1], 10)
  return Number.isFinite(value) ? value : null
}

export function parseHeaderFields(content: string): HeaderField[] {
  const fields: HeaderField[] = []
  const pattern = /^>\s*\*\*\[\s*(.+?)\s*\]\*\*\s*(.*)$/gm
  let match: RegExpExecArray | null
  while ((match = pattern.exec(content)) !== null) {
    fields.push({ rune: match[1].trim(), value: match[2].trim() })
  }
  return fields
}

export function headerValue(fields: HeaderField[], rune: string): string {
  return fields.find((field) => field.rune === rune)?.value ?? ""
}

export function splitSuggestions(value: string): string[] {
  if (!value || value.trim() === "-") return []
  return value
    .split(/\s+\/\s+/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
}

export function slugify(text: string): string {
  const slug = normalizeTitle(text)
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+/, "")
    .replace(/-+$/, "")
    .slice(0, 64)
    .replace(/-+$/, "")
  return slug || "untitled"
}

export function escapeYamlDoubleQuoted(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/"/g, '\\"')
}

export function yamlScalar(text: string): string {
  if (/^[A-Za-z0-9_./-]+$/.test(text)) return text
  return `"${escapeYamlDoubleQuoted(text)}"`
}

export interface PatchResult {
  text: string
  changed: boolean
}

export function patchTitleNumber(raw: string, bareTitle: string, newNumber: number): PatchResult {
  const linePattern = /^title:\s*(.*)$/m
  const match = linePattern.exec(raw)
  if (!match) return { text: raw, changed: false }

  const value = match[1].trim()
  const quote = value.startsWith('"') ? '"' : value.startsWith("'") ? "'" : ""
  const title = normalizeTitle(bareTitle)
  const replacement = `title: ${quote}${padNumber(newNumber)} - ${escapeForQuote(title, quote)}${quote}`
  if (replacement === match[0]) return { text: raw, changed: false }

  return { text: raw.replace(linePattern, replacement), changed: true }
}

function escapeForQuote(text: string, quote: string): string {
  if (quote === "'") return text.replace(/'/g, "''")
  if (quote === '"') return escapeYamlDoubleQuoted(text)
  return text
}

export function patchEntryNumber(raw: string, newNumber: number): PatchResult {
  const pattern = /^(>\s*\*\*\[\s*📜\s*Entry\s*\]\*\*\s*)(\d+)(\s*)$/m
  if (!pattern.test(raw)) return { text: raw, changed: false }
  const text = raw.replace(pattern, (_all, prefix: string, _old: string, suffix: string) => {
    return `${prefix}${padNumber(newNumber)}${suffix}`
  })
  return { text, changed: text !== raw }
}

export function patchChapterContent(
  raw: string,
  bareTitle: string,
  newNumber: number,
): PatchResult {
  const title = patchTitleNumber(raw, bareTitle, newNumber)
  const entry = patchEntryNumber(title.text, newNumber)
  return { text: entry.text, changed: title.changed || entry.changed }
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export function unique<T>(values: T[]): T[] {
  return [...new Set(values)]
}
