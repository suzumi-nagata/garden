export type IssueLevel = "error" | "warning" | "info"

export interface Issue {
  level: IssueLevel
  message: string
}

export interface HeaderField {
  rune: string
  value: string
}

export interface Chapter {
  path: string
  fileName: string
  slug: string
  number: number
  paddedNumber: string
  title: string
  bareTitle: string
  entryNumber: number | null
  raw: string
  mtimeMs: number
}

export interface Book {
  root: string
  contentRoot: string
  folderPath: string
  folderName: string
  theme: string
  tags: string[]
  chapters: Chapter[]
  issues: Issue[]
}

export interface Phrase {
  group: string
  text: string
}

export interface Phrasebook {
  phases: string[]
  openers: Phrase[]
  signoffs: Phrase[]
  postscripts: string[]
}

export interface TemplateDefaults {
  phase: string
  timeline: string[]
  alignment: string[]
  mana: string[]
  vessel: string[]
  familiar: string[]
  opener: string
  signoff: string
}

export interface Template {
  path: string
  name: string
  label: string
  header: HeaderField[]
  body: string
  signoff: string
  returnLink: string
  theme: string
  tags: string[]
  palette: {
    openers: string[]
    signoffs: string[]
    postscripts: string[]
  }
  defaults: TemplateDefaults
}

export interface Draft {
  templateIndex: number
  title: string
  positionText: string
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
}

export interface PlannedChapter {
  chapter: Chapter
  targetNumber: number
  targetFileName: string
  targetPath: string
  content: string
  contentChanged: boolean
  pathChanged: boolean
}

export interface NewFile {
  fileName: string
  targetPath: string
  content: string
  position: number
  title: string
}

export interface ArchiveMove {
  chapter: Chapter
  from: string
  to: string
}

export interface Plan {
  book: Book
  order: PlannedChapter[]
  newFile?: NewFile
  archives: ArchiveMove[]
  summary: string[]
}

export interface LinkReference {
  file: string
  line: number
  target: string
  chapterSlug: string
}

export interface ApplyResult {
  moved: number
  created: string | null
  archived: string[]
}

export interface UndoResult {
  restored: number
  archived: number
}
