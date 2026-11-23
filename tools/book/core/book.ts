import fs from "node:fs/promises"
import path from "node:path"
import matter from "gray-matter"
import { leadingNumber, parseEntryNumber, slugify, stripLeadingNumber } from "./text"
import type { Book, Chapter, Issue, LinkReference } from "./types"

const CHAPTER_PATTERN = /^(\d{3})-(.+)\.md$/

export async function discoverBooks(root: string): Promise<string[]> {
  const contentRoot = path.resolve(root, "content")
  let entries
  try {
    entries = await fs.readdir(contentRoot, { withFileTypes: true })
  } catch {
    return []
  }

  const books: string[] = []
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith(".")) continue
    const folder = path.join(contentRoot, entry.name)
    let files
    try {
      files = await fs.readdir(folder, { withFileTypes: true })
    } catch {
      continue
    }
    if (files.some((file) => file.isFile() && CHAPTER_PATTERN.test(file.name))) {
      books.push(entry.name)
    }
  }
  return books.sort((a, b) => a.localeCompare(b))
}

async function resolveBookFolder(root: string, bookName: string): Promise<string> {
  const contentRoot = path.resolve(root, "content")
  const direct =
    path.isAbsolute(bookName) || bookName.includes("/") || bookName.includes(path.sep)
      ? path.resolve(root, bookName)
      : path.resolve(contentRoot, bookName)

  if (await isDirectory(direct)) return direct

  const wanted = slugify(bookName)
  const entries = await fs.readdir(contentRoot, { withFileTypes: true }).catch(() => [])
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith(".")) continue
    if (slugify(entry.name) === wanted) return path.join(contentRoot, entry.name)
  }

  throw new Error(`Book folder not found: ${bookName} (looked in ${contentRoot})`)
}

async function isDirectory(folder: string): Promise<boolean> {
  try {
    return (await fs.stat(folder)).isDirectory()
  } catch {
    return false
  }
}

export async function readBook(root: string, bookName: string): Promise<Book> {
  const contentRoot = path.resolve(root, "content")
  const folderPath = await resolveBookFolder(root, bookName)
  const issues: Issue[] = []

  const relativeFolder = path.relative(contentRoot, folderPath)
  const folderName = relativeFolder.startsWith("..")
    ? path.basename(folderPath)
    : relativeFolder.split(path.sep).join("/")

  let indexData: Record<string, unknown> = {}
  try {
    const rawIndex = await fs.readFile(path.join(folderPath, "index.md"), "utf8")
    indexData = matter(rawIndex).data as Record<string, unknown>
  } catch {
    issues.push({ level: "warning", message: `${folderName}/index.md is missing.` })
  }

  const entries = await fs.readdir(folderPath, { withFileTypes: true })
  const chapters: Chapter[] = []
  const chapterThemes: string[] = []
  const seenNumbers = new Map<number, string>()

  for (const entry of entries) {
    if (!entry.isFile()) continue
    const match = CHAPTER_PATTERN.exec(entry.name)
    if (!match) continue

    const filePath = path.join(folderPath, entry.name)
    const raw = await fs.readFile(filePath, "utf8")
    const parsed = matter(raw)
    const data = parsed.data as Record<string, unknown>
    const title = typeof data.title === "string" ? data.title.trim() : ""
    const theme = typeof data.theme === "string" ? data.theme.trim() : ""
    const number = Number.parseInt(match[1], 10)
    const titleNumber = leadingNumber(title)
    const entryNumber = parseEntryNumber(parsed.content)
    const bareTitle = stripLeadingNumber(title) || match[2].replace(/-+/g, " ").trim()
    const stat = await fs.stat(filePath)

    if (theme) chapterThemes.push(theme)
    if (!title) {
      issues.push({ level: "warning", message: `${entry.name}: frontmatter title is missing.` })
    } else if (titleNumber !== number) {
      issues.push({
        level: "warning",
        message: `${entry.name}: title number ${titleNumber ?? "?"} does not match filename number ${match[1]}.`,
      })
    }

    if (entryNumber === null) {
      issues.push({ level: "warning", message: `${entry.name}: no "📜 Entry" line found.` })
    } else if (entryNumber !== number) {
      issues.push({
        level: "warning",
        message: `${entry.name}: entry number ${String(entryNumber).padStart(3, "0")} does not match filename number ${match[1]}.`,
      })
    }

    const duplicate = seenNumbers.get(number)
    if (duplicate) {
      issues.push({
        level: "error",
        message: `${entry.name}: number ${match[1]} is also used by ${duplicate}.`,
      })
    } else {
      seenNumbers.set(number, entry.name)
    }

    chapters.push({
      path: filePath,
      fileName: entry.name,
      slug: entry.name.replace(/\.md$/, ""),
      number,
      paddedNumber: match[1],
      title,
      bareTitle,
      entryNumber,
      raw,
      mtimeMs: stat.mtimeMs,
    })
  }

  chapters.sort((a, b) => a.number - b.number || a.fileName.localeCompare(b.fileName))

  for (let index = 1; index < chapters.length; index += 1) {
    const previous = chapters[index - 1]
    const current = chapters[index]
    if (current.number > previous.number + 1) {
      issues.push({
        level: "warning",
        message: `Numbering gap between ${previous.paddedNumber} and ${current.paddedNumber}. The tool will close it on save.`,
      })
    }
  }

  if (chapters.length === 0) {
    issues.push({ level: "error", message: `${folderName}: no NNN-*.md chapters found.` })
  }

  const indexTags = Array.isArray(indexData.tags)
    ? (indexData.tags as unknown[]).filter((tag): tag is string => typeof tag === "string")
    : []
  const tags = indexTags.length > 0 ? indexTags : ["grimoire"]

  const indexTheme = typeof indexData.theme === "string" ? indexData.theme.trim() : ""
  const theme = indexTheme || chapterThemes[0] || "witch"

  return {
    root,
    contentRoot,
    folderPath,
    folderName,
    theme,
    tags,
    chapters,
    issues,
  }
}

export async function findChapterLinks(book: Book): Promise<LinkReference[]> {
  const files: string[] = []
  await walkMarkdown(book.contentRoot, files)

  const chapterTargets = new Map<string, string>()
  for (const chapter of book.chapters) {
    chapterTargets.set(`${book.folderName}/${chapter.slug}`.toLowerCase(), chapter.slug)
  }

  const references: LinkReference[] = []
  for (const file of files) {
    const raw = await fs.readFile(file, "utf8")
    const lines = raw.split(/\r?\n/)
    for (let index = 0; index < lines.length; index += 1) {
      const linkPattern = /\[\[([^\]|#]+)(?:[#|][^\]]*)?\]\]/g
      let match: RegExpExecArray | null
      while ((match = linkPattern.exec(lines[index])) !== null) {
        const target = match[1].trim().replace(/\.md$/i, "").replace(/^\.\//, "")
        const chapterSlug = chapterTargets.get(target.toLowerCase())
        if (chapterSlug) {
          references.push({
            file,
            line: index + 1,
            target,
            chapterSlug,
          })
        }
      }
    }
  }
  return references
}

async function walkMarkdown(dir: string, out: string[]): Promise<void> {
  let entries
  try {
    entries = await fs.readdir(dir, { withFileTypes: true })
  } catch {
    return
  }
  for (const entry of entries) {
    if (entry.name.startsWith(".") || entry.name === "node_modules" || entry.name === "public") {
      continue
    }
    const fullPath = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      await walkMarkdown(fullPath, out)
    } else if (entry.isFile() && entry.name.endsWith(".md")) {
      out.push(fullPath)
    }
  }
}
