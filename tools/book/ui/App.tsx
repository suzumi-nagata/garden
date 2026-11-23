import { useEffect, useState } from "react"
import path from "node:path"
import { useApp, useInput, useWindowSize } from "ink"
import { findChapterLinks, readBook } from "../core/book"
import { generateEntry } from "../core/generate"
import { applyPlan, buildPlan, hasUndo, undoLast } from "../core/plan"
import { templateDefaults } from "../core/templates"
import { clamp } from "../core/text"
import type {
  Book,
  Chapter,
  Draft,
  Issue,
  LinkReference,
  Phrasebook,
  Plan,
  Template,
} from "../core/types"
import { ChapterList } from "./ChapterList"
import { Confirm } from "./Confirm"
import { EntryForm } from "./EntryForm"
import { Help } from "./Help"
import { PlanScreen } from "./PlanScreen"

type Mode = "list" | "form" | "plan" | "help" | "confirm"

type ConfirmState =
  | { kind: "archive"; chapter: Chapter }
  | { kind: "undo" }
  | { kind: "reload" }
  | { kind: "quit"; returnMode: Mode }

export interface AppProps {
  root: string
  bookName: string
  initialBook: Book
  templates: Template[]
  phrasebook: Phrasebook
  phrasebookPath: string | null
  templatePaths: string[]
  initialIssues: Issue[]
}

export default function App(props: AppProps) {
  const { exit } = useApp()
  const { columns, rows } = useWindowSize()

  const [book, setBook] = useState(props.initialBook)
  const [order, setOrder] = useState<Chapter[]>(props.initialBook.chapters)
  const [selected, setSelected] = useState(0)
  const [mode, setMode] = useState<Mode>("list")
  const [draft, setDraft] = useState<Draft | null>(null)
  const [plan, setPlan] = useState<Plan | null>(null)
  const [previewContent, setPreviewContent] = useState<string | undefined>(undefined)
  const [planOrigin, setPlanOrigin] = useState<"new" | "list">("list")
  const [confirm, setConfirm] = useState<ConfirmState | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [messageKind, setMessageKind] = useState<"info" | "success" | "error">("info")
  const [undoAvailable, setUndoAvailable] = useState(false)
  const [links, setLinks] = useState<LinkReference[]>([])
  const [busy, setBusy] = useState(false)

  const dirty = !sameOrder(order, book.chapters)
  const linkIssue: Issue | null =
    links.length > 0
      ? {
          level: "warning",
          message: `${links.length} wiki link${links.length === 1 ? "" : "s"} point at chapter files. Reordering is blocked until they are updated.`,
        }
      : null
  const issues: Issue[] = [
    ...book.issues,
    ...props.initialIssues,
    ...(linkIssue ? [linkIssue] : []),
  ]
  const errors = issues.filter((issue) => issue.level === "error").length
  const warnings = issues.filter((issue) => issue.level === "warning").length

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const [canUndo, foundLinks] = await Promise.all([
        hasUndo(props.root),
        findChapterLinks(props.initialBook).catch(() => []),
      ])
      if (cancelled) return
      setUndoAvailable(canUndo)
      setLinks(foundLinks)
    })()
    return () => {
      cancelled = true
    }
  }, [props.root, props.initialBook])

  useEffect(() => {
    if (!message) return
    const timer = setTimeout(() => setMessage(null), 6000)
    return () => clearTimeout(timer)
  }, [message])

  function showMessage(text: string, kind: "info" | "success" | "error" = "info") {
    setMessage(text)
    setMessageKind(kind)
  }

  function requestQuit() {
    if (busy) return
    if (mode === "confirm") return
    if (dirty || mode === "form" || mode === "plan") {
      setConfirm({ kind: "quit", returnMode: mode })
      setMode("confirm")
      return
    }
    exit()
  }

  useInput((input, key) => {
    if (key.ctrl && input === "c") requestQuit()
  })

  function select(index: number) {
    setSelected(clamp(index, 0, Math.max(0, order.length - 1)))
  }

  function move(from: number, to: number) {
    if (to < 0 || to >= order.length) return
    const next = [...order]
    const [item] = next.splice(from, 1)
    next.splice(to, 0, item)
    setOrder(next)
    setSelected(to)
  }

  function openNew() {
    if (props.templates.length === 0) {
      showMessage("No templates loaded. Restart with --templates <dir>.", "error")
      return
    }
    const template = props.templates[0]
    const defaults = templateDefaults(template, props.phrasebook)
    setDraft({
      templateIndex: 0,
      title: "",
      positionText: String(Math.min(selected + 1, order.length)),
      ...defaults,
    })
    setMode("form")
  }

  function openPreview(current: Draft): string | null {
    if (links.length > 0) {
      return `Cannot renumber: ${links.length} wiki link${links.length === 1 ? "" : "s"} point at chapter files.`
    }
    const template = props.templates[current.templateIndex]
    if (!template) return "No template selected."

    const parsedPosition = Number.parseInt(current.positionText, 10)
    const insertIndex = Number.isFinite(parsedPosition) ? clamp(parsedPosition, 0, order.length) : 0
    const generated = generateEntry({
      number: insertIndex + 1,
      title: current.title,
      phase: current.phase,
      timeline: current.timeline,
      subject: current.subject,
      alignment: current.alignment,
      mana: current.mana,
      vessel: current.vessel,
      familiar: current.familiar,
      opener: current.opener,
      signoff: current.signoff,
      postscript: current.postscript,
      body: template.body,
      theme: book.theme,
      tags: [...book.tags, ...template.tags],
      folderName: book.folderName,
    })

    try {
      const nextPlan = buildPlan({
        book,
        order,
        newEntry: {
          position: insertIndex,
          fileName: generated.fileName,
          content: generated.content,
          title: generated.fullTitle,
        },
      })
      setPlan(nextPlan)
      setPreviewContent(generated.content)
      setPlanOrigin("new")
      setMode("plan")
      return null
    } catch (error) {
      return errorMessage(error)
    }
  }

  function saveOrder() {
    if (!dirty) {
      showMessage("No changes to save.", "info")
      return
    }
    if (links.length > 0) {
      showMessage(
        `Cannot renumber: ${links.length} wiki link${links.length === 1 ? "" : "s"} point at chapter files.`,
        "error",
      )
      return
    }
    try {
      const nextPlan = buildPlan({ book, order })
      setPlan(nextPlan)
      setPreviewContent(undefined)
      setPlanOrigin("list")
      setMode("plan")
    } catch (error) {
      showMessage(errorMessage(error), "error")
    }
  }

  function archiveSelected() {
    const chapter = order[selected]
    if (!chapter) return
    if (links.length > 0) {
      showMessage(
        `Cannot renumber: ${links.length} wiki link${links.length === 1 ? "" : "s"} point at chapter files.`,
        "error",
      )
      return
    }
    setConfirm({ kind: "archive", chapter })
    setMode("confirm")
  }

  function askUndo() {
    if (!undoAvailable) {
      showMessage("Nothing to undo.", "info")
      return
    }
    setConfirm({ kind: "undo" })
    setMode("confirm")
  }

  function askReload() {
    if (dirty) {
      setConfirm({ kind: "reload" })
      setMode("confirm")
      return
    }
    void doReload()
  }

  async function reload(selectPath?: string) {
    setBusy(true)
    try {
      const nextBook = await readBook(props.root, props.bookName)
      setBook(nextBook)
      setOrder(nextBook.chapters)
      const wanted = selectPath
        ? nextBook.chapters.findIndex((chapter) => chapter.path === selectPath)
        : -1
      setSelected((current) =>
        wanted >= 0 ? wanted : clamp(current, 0, Math.max(0, nextBook.chapters.length - 1)),
      )
      setUndoAvailable(await hasUndo(props.root))
      setLinks(await findChapterLinks(nextBook))
      return nextBook
    } finally {
      setBusy(false)
    }
  }

  async function doReload() {
    try {
      await reload()
      showMessage("Reloaded from disk.", "success")
    } catch (error) {
      showMessage(errorMessage(error), "error")
    }
  }

  async function doUndo() {
    setBusy(true)
    try {
      const result = await undoLast(props.root)
      await reload()
      showMessage(
        `Undid the last change. Restored ${result.restored} file${result.restored === 1 ? "" : "s"}.`,
        "success",
      )
    } catch (error) {
      showMessage(errorMessage(error), "error")
    } finally {
      setBusy(false)
    }
  }

  async function applyCurrentPlan() {
    if (!plan || busy) return
    setBusy(true)
    try {
      const result = await applyPlan(plan)
      const selectPath = plan.newFile?.targetPath
      await reload(selectPath)
      setPlan(null)
      setPreviewContent(undefined)
      setPlanOrigin("list")
      setDraft(null)
      setMode("list")
      const pieces = ["Applied changes."]
      if (result.created) pieces.push(`Created ${path.basename(result.created)}.`)
      if (result.moved > 0) pieces.push(`Renumbered ${result.moved}.`)
      if (result.archived.length > 0) pieces.push(`Archived ${result.archived.length}.`)
      showMessage(pieces.join(" "), "success")
    } catch (error) {
      showMessage(errorMessage(error), "error")
    } finally {
      setBusy(false)
    }
  }

  function cancelPlan() {
    if (busy) return
    setPlan(null)
    setPreviewContent(undefined)
    setMode(planOrigin === "new" && draft ? "form" : "list")
  }

  function cancelForm() {
    setDraft(null)
    setMode("list")
  }

  async function confirmYes() {
    const current = confirm
    setConfirm(null)
    setMode("list")
    if (!current) return

    if (current.kind === "archive") {
      try {
        const remaining = order.filter((chapter) => chapter.path !== current.chapter.path)
        const nextPlan = buildPlan({ book, order: remaining, archives: [current.chapter] })
        setPlan(nextPlan)
        setPreviewContent(undefined)
        setPlanOrigin("list")
        setMode("plan")
      } catch (error) {
        showMessage(errorMessage(error), "error")
      }
      return
    }

    if (current.kind === "undo") {
      await doUndo()
      return
    }
    if (current.kind === "reload") {
      await doReload()
      return
    }
    if (current.kind === "quit") {
      exit()
    }
  }

  function confirmNo() {
    const current = confirm
    setConfirm(null)
    if (current?.kind === "quit") {
      setMode(current.returnMode)
      return
    }
    setMode("list")
  }

  if (mode === "confirm" && confirm) {
    const copy = confirmCopy(confirm)
    return (
      <Confirm
        title={copy.title}
        message={copy.message}
        detail={copy.detail}
        columns={columns}
        onYes={() => void confirmYes()}
        onNo={confirmNo}
      />
    )
  }

  if (mode === "help") {
    return (
      <Help
        bookName={book.folderName}
        templatePaths={props.templatePaths}
        phrasebookPath={props.phrasebookPath}
        issues={issues}
        columns={columns}
        rows={rows}
        onClose={() => setMode("list")}
      />
    )
  }

  if (mode === "form" && draft) {
    return (
      <EntryForm
        templates={props.templates}
        phrasebook={props.phrasebook}
        book={book}
        order={order}
        draft={draft}
        columns={columns}
        rows={rows}
        onChange={setDraft}
        onPreview={openPreview}
        onCancel={cancelForm}
      />
    )
  }

  if (mode === "plan" && plan) {
    return (
      <PlanScreen
        plan={plan}
        previewContent={previewContent}
        columns={columns}
        rows={rows}
        busy={busy}
        message={message}
        messageKind={messageKind}
        onApply={() => void applyCurrentPlan()}
        onCancel={cancelPlan}
      />
    )
  }

  return (
    <ChapterList
      bookName={book.folderName}
      chapters={order}
      selected={selected}
      dirty={dirty}
      errors={errors}
      warnings={warnings}
      columns={columns}
      rows={rows}
      message={message}
      messageKind={messageKind}
      undoAvailable={undoAvailable}
      onSelect={select}
      onMove={move}
      onNew={openNew}
      onArchive={archiveSelected}
      onSave={saveOrder}
      onUndo={askUndo}
      onReload={askReload}
      onQuit={requestQuit}
      onHelp={() => setMode("help")}
    />
  )
}

function sameOrder(left: Chapter[], right: Chapter[]): boolean {
  if (left.length !== right.length) return false
  for (let index = 0; index < left.length; index += 1) {
    if (left[index].path !== right[index].path) return false
  }
  return true
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function confirmCopy(state: ConfirmState): {
  title: string
  message: string
  detail?: string
} {
  if (state.kind === "archive") {
    return {
      title: "Archive entry",
      message: `Archive ${state.chapter.paddedNumber} - ${state.chapter.bareTitle}?`,
      detail:
        "The file moves to .archive/ and the later entries shift down by one. Nothing is deleted.",
    }
  }
  if (state.kind === "undo") {
    return {
      title: "Undo last change",
      message: "Restore the book to the state before the last apply?",
      detail: "Undo is refused if any file changed since then, so newer edits are safe.",
    }
  }
  if (state.kind === "reload") {
    return {
      title: "Reload from disk",
      message: "Discard the unsaved order changes and reload?",
      detail: "The on-disk files have not been changed yet.",
    }
  }
  return {
    title: "Quit",
    message: "You have unsaved changes. Quit anyway?",
    detail: "The on-disk files have not been changed.",
  }
}
