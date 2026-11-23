import crypto from "node:crypto"
import { existsSync } from "node:fs"
import fs from "node:fs/promises"
import path from "node:path"
import { padNumber, patchChapterContent } from "./text"
import type {
  ApplyResult,
  ArchiveMove,
  Book,
  Chapter,
  NewFile,
  Plan,
  PlannedChapter,
  UndoResult,
} from "./types"

const TEMP_PREFIX = ".book-tmp-"
const CHAPTER_FILE = /^\d{3}-.+\.md$/

interface JournalFile {
  path: string
  content: string
}

interface JournalArchive {
  from: string
  to: string
}

interface Journal {
  version: 1
  createdAt: string
  bookFolder: string
  before: JournalFile[]
  afterHashes: Record<string, string>
  archiveHashes: Record<string, string>
  archives: JournalArchive[]
}

export interface BuildPlanInput {
  book: Book
  order: Chapter[]
  newEntry?: {
    position: number
    fileName: string
    content: string
    title: string
  }
  archives?: Chapter[]
}

export function buildPlan(input: BuildPlanInput): Plan {
  const { book, order } = input
  const archives = input.archives ?? []
  const newEntry = input.newEntry

  if (newEntry && (newEntry.position < 0 || newEntry.position > order.length)) {
    throw new Error(`Insert position ${newEntry.position} is outside 0..${order.length}.`)
  }

  const bookPaths = new Set(book.chapters.map((chapter) => chapter.path))
  const orderPaths = new Set(order.map((chapter) => chapter.path))
  const archivePaths = new Set(archives.map((chapter) => chapter.path))

  if (orderPaths.size !== order.length || archivePaths.size !== archives.length) {
    throw new Error("The plan contains the same chapter more than once.")
  }
  for (const chapter of [...order, ...archives]) {
    if (!bookPaths.has(chapter.path)) {
      throw new Error(`Unknown chapter in plan: ${chapter.path}`)
    }
  }
  for (const chapterPath of orderPaths) {
    if (archivePaths.has(chapterPath)) {
      throw new Error(`Chapter ${chapterPath} is both in the order and archived.`)
    }
  }
  if (orderPaths.size + archivePaths.size !== bookPaths.size) {
    throw new Error("The plan must contain every chapter exactly once.")
  }

  const total = order.length + (newEntry ? 1 : 0)
  if (total > 999) {
    throw new Error("A book cannot have more than 999 numbered entries.")
  }

  const items: PlannedChapter[] = []
  let orderIndex = 0

  for (let slot = 0; slot < total; slot += 1) {
    if (newEntry && slot === newEntry.position) continue
    const chapter = order[orderIndex]
    orderIndex += 1
    if (!chapter) throw new Error(`Internal error: missing chapter for slot ${slot}.`)

    const targetNumber = slot + 1
    const slugPart = chapter.fileName.replace(/^\d{3}-/, "")
    const targetFileName = `${padNumber(targetNumber)}-${slugPart}`
    const targetPath = path.join(book.folderPath, targetFileName)
    const patched = patchChapterContent(chapter.raw, chapter.bareTitle, targetNumber)

    items.push({
      chapter,
      targetNumber,
      targetFileName,
      targetPath,
      content: patched.text,
      contentChanged: patched.changed,
      pathChanged: targetPath !== chapter.path,
    })
  }

  if (orderIndex !== order.length) {
    throw new Error("Internal error: not every chapter was placed in the plan.")
  }

  let newFile: NewFile | undefined
  if (newEntry) {
    const targetNumber = newEntry.position + 1
    const slugPart = newEntry.fileName.replace(/^\d{3}-/, "")
    const targetFileName = `${padNumber(targetNumber)}-${slugPart}`
    newFile = {
      fileName: targetFileName,
      targetPath: path.join(book.folderPath, targetFileName),
      content: newEntry.content,
      position: newEntry.position,
      title: newEntry.title,
    }
  }

  const archiveDir = path.join(book.folderPath, ".archive")
  const usedArchiveTargets = new Set<string>()
  const archiveMoves: ArchiveMove[] = archives.map((chapter) => {
    const target = archiveTarget(archiveDir, chapter.fileName, usedArchiveTargets)
    return { chapter, from: chapter.path, to: target }
  })

  const targetPaths = [
    ...items.map((item) => item.targetPath),
    ...(newFile ? [newFile.targetPath] : []),
  ]
  const duplicateTargets = findDuplicates(targetPaths)
  if (duplicateTargets.length > 0) {
    throw new Error(`Two entries would be written to ${duplicateTargets[0]}.`)
  }

  const chapterPaths = new Set(book.chapters.map((chapter) => chapter.path))
  for (const targetPath of targetPaths) {
    if (existsSync(targetPath) && !chapterPaths.has(targetPath)) {
      throw new Error(`A file already exists at ${targetPath}.`)
    }
  }

  const summary: string[] = []
  if (newFile) {
    summary.push(`Create ${newFile.fileName} (${newFile.title})`)
  }
  const moved = items.filter((item) => item.pathChanged).length
  if (moved > 0) {
    summary.push(`Renumber ${moved} chapter${moved === 1 ? "" : "s"}`)
  }
  const fixed = items.filter((item) => item.contentChanged && !item.pathChanged).length
  if (fixed > 0) {
    summary.push(`Repair ${fixed} title${fixed === 1 ? "" : "s"}`)
  }
  for (const archive of archiveMoves) {
    summary.push(
      `Archive ${archive.chapter.paddedNumber} - ${archive.chapter.bareTitle} to .archive/`,
    )
  }
  if (summary.length === 0) summary.push("No changes")

  return {
    book,
    order: items,
    newFile,
    archives: archiveMoves,
    summary,
  }
}

function archiveTarget(archiveDir: string, fileName: string, used: Set<string>): string {
  let target = path.join(archiveDir, fileName)
  if (!existsSync(target) && !used.has(target)) {
    used.add(target)
    return target
  }

  const extension = path.extname(fileName)
  const base = path.basename(fileName, extension)
  const stamp = new Date().toISOString().replace(/[:.]/g, "-")
  let candidate = path.join(archiveDir, `${base}-${stamp}${extension}`)
  let counter = 2
  while (existsSync(candidate) || used.has(candidate)) {
    candidate = path.join(archiveDir, `${base}-${stamp}-${counter}${extension}`)
    counter += 1
  }
  used.add(candidate)
  return candidate
}

function findDuplicates(values: string[]): string[] {
  const seen = new Set<string>()
  const duplicates = new Set<string>()
  for (const value of values) {
    if (seen.has(value)) duplicates.add(value)
    seen.add(value)
  }
  return [...duplicates]
}

export async function applyPlan(plan: Plan): Promise<ApplyResult> {
  await verifyBookUnchanged(plan.book)
  for (const archive of plan.archives) {
    if (existsSync(archive.to)) {
      throw new Error(`Archive target already exists: ${archive.to}`)
    }
  }

  const root = plan.book.root
  const stateDir = path.join(root, ".book")
  const journalPath = path.join(stateDir, "undo.json")
  await fs.mkdir(stateDir, { recursive: true })

  const journal: Journal = {
    version: 1,
    createdAt: new Date().toISOString(),
    bookFolder: plan.book.folderPath,
    before: plan.book.chapters
      .map((chapter) => ({ path: chapter.path, content: chapter.raw }))
      .sort((a, b) => a.path.localeCompare(b.path)),
    afterHashes: {},
    archiveHashes: {},
    archives: plan.archives.map((archive) => ({ from: archive.from, to: archive.to })),
  }
  await writeJsonAtomic(journalPath, journal)

  try {
    if (plan.archives.length > 0) {
      await fs.mkdir(path.join(plan.book.folderPath, ".archive"), { recursive: true })
    }

    const moves: Array<{ from: string; to: string }> = [
      ...plan.order
        .filter((item) => item.pathChanged)
        .map((item) => ({ from: item.chapter.path, to: item.targetPath })),
      ...plan.archives.map((archive) => ({ from: archive.from, to: archive.to })),
    ]

    const temporary: Array<{ temp: string; to: string }> = []
    for (const move of moves) {
      const temp = path.join(
        plan.book.folderPath,
        `${TEMP_PREFIX}${crypto.randomUUID()}-${path.basename(move.from)}`,
      )
      await fs.rename(move.from, temp)
      temporary.push({ temp, to: move.to })
    }

    for (const move of temporary) {
      await fs.mkdir(path.dirname(move.to), { recursive: true })
      await fs.rename(move.temp, move.to)
    }

    for (const item of plan.order) {
      if (item.contentChanged) {
        await writeFileAtomic(item.targetPath, item.content)
      }
    }

    if (plan.newFile) {
      await writeFileAtomic(plan.newFile.targetPath, plan.newFile.content)
    }

    const chapterFiles = await listChapterFiles(plan.book.folderPath)
    journal.afterHashes = {}
    for (const file of chapterFiles) {
      journal.afterHashes[file] = await sha1File(file)
    }

    const archiveDir = path.join(plan.book.folderPath, ".archive")
    journal.archiveHashes = {}
    for (const file of await listArchiveFiles(archiveDir)) {
      journal.archiveHashes[file] = await sha1File(file)
    }

    await writeJsonAtomic(journalPath, journal)

    return {
      moved: plan.order.filter((item) => item.pathChanged).length,
      created: plan.newFile?.targetPath ?? null,
      archived: plan.archives.map((archive) => archive.to),
    }
  } catch (error) {
    try {
      await restoreFromJournal(journal)
      await fs.rm(journalPath, { force: true })
    } catch (rollbackError) {
      throw new Error(
        `Apply failed: ${errorMessage(error)}. Rollback also failed: ${errorMessage(rollbackError)}. The undo journal is at ${journalPath}.`,
      )
    }
    throw error
  }
}

export async function undoLast(root: string): Promise<UndoResult> {
  const journalPath = path.join(root, ".book", "undo.json")
  let journal: Journal
  try {
    journal = JSON.parse(await fs.readFile(journalPath, "utf8")) as Journal
  } catch {
    throw new Error("No undo journal found. Nothing has been applied yet.")
  }
  if (journal.version !== 1) {
    throw new Error("The undo journal has an unsupported version.")
  }

  const currentFiles = await listChapterFiles(journal.bookFolder)
  const expectedFiles = Object.keys(journal.afterHashes).sort()
  const actualFiles = currentFiles.map((file) => path.resolve(file)).sort()
  if (!sameList(expectedFiles, actualFiles)) {
    throw new Error(
      "The book changed since the last apply. Refusing to undo, so your newer edits are safe.",
    )
  }

  for (const file of currentFiles) {
    const actual = await sha1File(file)
    if (actual !== journal.afterHashes[file]) {
      throw new Error(
        `Refusing to undo: ${path.relative(journal.bookFolder, file)} changed since the last apply.`,
      )
    }
  }

  const archiveDir = path.join(journal.bookFolder, ".archive")
  const archiveFiles = await listArchiveFiles(archiveDir)
  for (const file of archiveFiles) {
    const expected = journal.archiveHashes[file]
    if (!expected) {
      throw new Error(`Refusing to undo: unexpected file in .archive: ${path.basename(file)}.`)
    }
    const actual = await sha1File(file)
    if (actual !== expected) {
      throw new Error(
        `Refusing to undo: .archive/${path.basename(file)} changed since the last apply.`,
      )
    }
  }
  for (const [file] of Object.entries(journal.archiveHashes)) {
    if (!archiveFiles.includes(file)) {
      throw new Error(`Refusing to undo: archived file is missing: ${path.basename(file)}.`)
    }
  }

  await restoreFromJournal(journal)
  await fs.rm(journalPath, { force: true })
  return {
    restored: journal.before.length,
    archived: journal.archives.length,
  }
}

export async function hasUndo(root: string): Promise<boolean> {
  try {
    const stat = await fs.stat(path.join(root, ".book", "undo.json"))
    return stat.isFile()
  } catch {
    return false
  }
}

async function restoreFromJournal(journal: Journal): Promise<void> {
  await resetBookFiles(journal.bookFolder)

  const archiveDir = path.join(journal.bookFolder, ".archive")
  for (const archive of journal.archives) {
    if (!existsSync(archive.to)) continue
    if (existsSync(archive.from)) {
      throw new Error(`Cannot restore ${basename(archive.from)}: the path is already occupied.`)
    }
    await fs.mkdir(path.dirname(archive.from), { recursive: true })
    await fs.rename(archive.to, archive.from)
  }

  for (const file of journal.before) {
    await fs.mkdir(path.dirname(file.path), { recursive: true })
    await writeFileAtomic(file.path, file.content)
  }

  try {
    const remaining = await fs.readdir(archiveDir)
    if (remaining.length === 0) await fs.rmdir(archiveDir)
  } catch {
    // The archive folder may not exist.
  }
}

async function resetBookFiles(folder: string): Promise<void> {
  const entries = await fs.readdir(folder, { withFileTypes: true })
  for (const entry of entries) {
    if (!entry.isFile()) continue
    if (entry.name.startsWith(TEMP_PREFIX) || CHAPTER_FILE.test(entry.name)) {
      await fs.rm(path.join(folder, entry.name), { force: true })
    }
  }
}

async function verifyBookUnchanged(book: Book): Promise<void> {
  const currentPaths = await listChapterFiles(book.folderPath)
  const expectedPaths = book.chapters.map((chapter) => path.resolve(chapter.path)).sort()
  if (!sameList(currentPaths, expectedPaths)) {
    throw new Error("The set of chapter files changed on disk. Reload before applying.")
  }
  for (const chapter of book.chapters) {
    const current = await fs.readFile(chapter.path, "utf8")
    if (current !== chapter.raw) {
      throw new Error(`${chapter.fileName} changed on disk. Reload before applying.`)
    }
  }
}

export async function listChapterFiles(folder: string): Promise<string[]> {
  const entries = await fs.readdir(folder, { withFileTypes: true })
  return entries
    .filter((entry) => entry.isFile() && CHAPTER_FILE.test(entry.name))
    .map((entry) => path.resolve(folder, entry.name))
    .sort()
}

async function listArchiveFiles(archiveDir: string): Promise<string[]> {
  let entries
  try {
    entries = await fs.readdir(archiveDir, { withFileTypes: true })
  } catch {
    return []
  }
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".md"))
    .map((entry) => path.resolve(archiveDir, entry.name))
    .sort()
}

async function writeFileAtomic(file: string, content: string): Promise<void> {
  const folder = path.dirname(file)
  await fs.mkdir(folder, { recursive: true })
  const temp = path.join(folder, `${TEMP_PREFIX}${crypto.randomUUID()}`)
  await fs.writeFile(temp, content, "utf8")
  await fs.rename(temp, file)
}

async function writeJsonAtomic(file: string, value: unknown): Promise<void> {
  await writeFileAtomic(file, `${JSON.stringify(value, null, 2)}\n`)
}

async function sha1File(file: string): Promise<string> {
  const hash = crypto.createHash("sha1")
  hash.update(await fs.readFile(file))
  return hash.digest("hex")
}

function sameList(left: string[], right: string[]): boolean {
  if (left.length !== right.length) return false
  for (let index = 0; index < left.length; index += 1) {
    if (path.resolve(left[index]) !== path.resolve(right[index])) return false
  }
  return true
}

function basename(file: string): string {
  return path.basename(file)
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
