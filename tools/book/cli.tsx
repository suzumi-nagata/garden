#!/usr/bin/env node
import { render } from "ink"
import { parseArgs } from "node:util"
import fs from "node:fs/promises"
import path from "node:path"
import { discoverBooks, findChapterLinks, readBook } from "./core/book"
import { loadTemplates } from "./core/templates"
import { undoLast } from "./core/plan"
import type { Issue } from "./core/types"
import App from "./ui/App"

const HELP = `Usage: npm run book -- [options] [template paths...]

Manage the numbered notes of a book, renumber them safely, and create new
entries from the grimoire templates.

Options:
  --book <folder>       Book folder under content/ (default: auto-detect)
  --root <dir>          Vault root (default: current directory)
  --templates <path>    Template file or directory (repeatable)
  --phrasebook <file>   Phrase palette file
  --list                Print the book order and exit
  --check               Validate the book, templates and links, then exit
  --undo                Undo the last applied change
  --json                JSON output for --list and --check
  --help                Show this help

If no template path is given, content/templates is used. Any positional path
is treated as a template file or directory.

Examples:
  npm run book
  npm run book -- --book "SRS Grimoire" --templates content/templates
  npm run book -- content/templates/grimoire-entry.md content/templates/grimoire-recovery.md
  npm run book -- --list
  npm run book -- --check
  npm run book -- --undo

The TUI keys:
  j/k or arrows   move the selection
  J/K or shift   reorder the selected entry
  n               new entry from a template
  d               archive the selected entry
  s               save the current order
  u               undo the last applied change
  r               reload, ? help, q quit
`

async function main() {
  let parsed
  try {
    parsed = parseArgs({
      options: {
        book: { type: "string" },
        root: { type: "string" },
        templates: { type: "string", multiple: true },
        phrasebook: { type: "string" },
        list: { type: "boolean", default: false },
        check: { type: "boolean", default: false },
        undo: { type: "boolean", default: false },
        json: { type: "boolean", default: false },
        help: { type: "boolean", default: false },
      },
      allowPositionals: true,
      strict: true,
    })
  } catch (error) {
    console.error(`book: ${errorMessage(error)}\n`)
    console.error(HELP)
    process.exitCode = 1
    return
  }

  const { values, positionals } = parsed
  if (values.help) {
    console.log(HELP)
    return
  }

  const root = path.resolve(values.root ?? process.cwd())

  if (values.undo) {
    const result = await undoLast(root)
    console.log(
      `Undid the last change. Restored ${result.restored} file${result.restored === 1 ? "" : "s"} and moved back ${result.archived} archived file${result.archived === 1 ? "" : "s"}.`,
    )
    return
  }

  const positionalTemplates = [...positionals]
  let bookName = values.book

  if (!bookName && positionalTemplates.length > 0) {
    const candidate = path.resolve(root, "content", positionalTemplates[0])
    if (await isBookFolder(candidate)) {
      bookName = positionalTemplates.shift()
    }
  }

  if (!bookName) {
    const books = await discoverBooks(root)
    if (books.length === 0) {
      throw new Error("No numbered book folders found under content/. Pass --book <folder>.")
    }
    if (books.length > 1) {
      throw new Error(`Multiple books found: ${books.join(", ")}. Pass --book <folder>.`)
    }
    bookName = books[0]
  }

  const book = await readBook(root, bookName)

  const templatePaths = [...(values.templates ?? []), ...positionalTemplates]
  if (templatePaths.length === 0) {
    templatePaths.push(path.join(root, "content", "templates"))
  }

  const loaded = await loadTemplates({
    root,
    templatePaths,
    phrasebookPath: values.phrasebook,
  })

  const links = await findChapterLinks(book)
  const issues: Issue[] = [...book.issues, ...loaded.issues]
  if (links.length > 0) {
    issues.push({
      level: "warning",
      message: `${links.length} wiki link${links.length === 1 ? "" : "s"} point at chapter files. Reordering is blocked until they are updated.`,
    })
  }

  if (values.list) {
    if (values.json) {
      console.log(
        JSON.stringify(
          {
            book: book.folderName,
            chapters: book.chapters.map((chapter) => ({
              number: chapter.number,
              title: chapter.bareTitle,
              file: path.relative(root, chapter.path),
            })),
            issues,
          },
          null,
          2,
        ),
      )
    } else {
      console.log(`${book.folderName} (${book.chapters.length} entries)`)
      for (const chapter of book.chapters) {
        console.log(`  ${chapter.paddedNumber}  ${chapter.bareTitle}`)
      }
    }
    return
  }

  if (values.check) {
    if (values.json) {
      console.log(
        JSON.stringify(
          {
            book: book.folderName,
            templates: loaded.templates.map((template) => ({
              name: template.name,
              path: path.relative(root, template.path),
            })),
            phrasebook: loaded.phrasebookPath ? path.relative(root, loaded.phrasebookPath) : null,
            links,
            issues,
          },
          null,
          2,
        ),
      )
    } else if (issues.length === 0 && links.length === 0) {
      console.log("All good.")
    } else {
      printIssues(issues)
      for (const link of links) {
        console.log(`  · ${path.relative(root, link.file)}:${link.line} links to ${link.target}`)
      }
    }
    process.exitCode = issues.some((issue) => issue.level === "error") ? 1 : 0
    return
  }

  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    console.error(
      "The TUI needs an interactive terminal. Use --list or --check, or run it from a terminal.",
    )
    process.exitCode = 1
    return
  }

  const app = render(
    <App
      root={root}
      bookName={bookName}
      initialBook={book}
      templates={loaded.templates}
      phrasebook={loaded.phrasebook}
      phrasebookPath={loaded.phrasebookPath}
      templatePaths={templatePaths}
      initialIssues={loaded.issues}
    />,
  )
  await app.waitUntilExit()
}

function printIssues(issues: Issue[]) {
  for (const issue of issues) {
    const mark = issue.level === "error" ? "✖" : issue.level === "warning" ? "⚠" : "·"
    console.log(`  ${mark} ${issue.message}`)
  }
}

async function isBookFolder(folder: string): Promise<boolean> {
  try {
    const entries = await fs.readdir(folder)
    return entries.some((name) => /^\d{3}-.+\.md$/.test(name))
  } catch {
    return false
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

main().catch((error) => {
  console.error(`book: ${errorMessage(error)}`)
  process.exitCode = 1
})
