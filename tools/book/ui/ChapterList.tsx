import { Box, Text, useInput } from "ink"
import type { Chapter } from "../core/types"
import { pad, truncate } from "./common"

export interface ChapterListProps {
  bookName: string
  chapters: Chapter[]
  selected: number
  dirty: boolean
  errors: number
  warnings: number
  columns: number
  rows: number
  message: string | null
  messageKind: "info" | "success" | "error"
  undoAvailable: boolean
  onSelect: (index: number) => void
  onMove: (from: number, to: number) => void
  onNew: () => void
  onArchive: () => void
  onSave: () => void
  onUndo: () => void
  onReload: () => void
  onQuit: () => void
  onHelp: () => void
}

export function ChapterList(props: ChapterListProps) {
  const {
    bookName,
    chapters,
    selected,
    dirty,
    errors,
    warnings,
    columns,
    rows,
    message,
    messageKind,
    undoAvailable,
  } = props

  useInput((input, key) => {
    if (key.ctrl || key.meta) return
    if (key.upArrow || input === "k") {
      props.onSelect(Math.max(0, selected - 1))
      return
    }
    if (key.downArrow || input === "j") {
      props.onSelect(Math.min(chapters.length - 1, selected + 1))
      return
    }
    if (key.pageUp) {
      props.onSelect(Math.max(0, selected - 10))
      return
    }
    if (key.pageDown) {
      props.onSelect(Math.min(chapters.length - 1, selected + 10))
      return
    }
    if (key.home || input === "g") {
      props.onSelect(0)
      return
    }
    if (key.end || input === "G") {
      props.onSelect(Math.max(0, chapters.length - 1))
      return
    }
    if ((key.shift && key.upArrow) || input === "K") {
      if (selected > 0) props.onMove(selected, selected - 1)
      return
    }
    if ((key.shift && key.downArrow) || input === "J") {
      if (selected < chapters.length - 1) props.onMove(selected, selected + 1)
      return
    }
    if (input === "n") {
      props.onNew()
      return
    }
    if (input === "d") {
      props.onArchive()
      return
    }
    if (input === "s") {
      props.onSave()
      return
    }
    if (input === "u") {
      props.onUndo()
      return
    }
    if (input === "r") {
      props.onReload()
      return
    }
    if (input === "?") {
      props.onHelp()
      return
    }
    if (input === "q") {
      props.onQuit()
    }
  })

  const innerWidth = Math.max(20, columns - 6)
  const chrome = 8
  const available = Math.max(3, rows - chrome)
  const listHeight = chapters.length > available ? Math.max(1, available - 2) : available
  const start = Math.min(
    Math.max(0, selected - Math.floor(listHeight / 2)),
    Math.max(0, chapters.length - listHeight),
  )
  const hasAbove = start > 0
  const hasBelow = start + listHeight < chapters.length
  const visible = chapters.slice(start, start + listHeight)
  const titleWidth = Math.max(8, innerWidth - 7)

  const status: string[] = [`${chapters.length} ${chapters.length === 1 ? "entry" : "entries"}`]
  if (dirty) status.push("● unsaved")
  if (undoAvailable) status.push("↶ undo")
  if (errors > 0) status.push(`✖ ${errors} ${errors === 1 ? "error" : "errors"}`)
  if (warnings > 0) status.push(`⚠ ${warnings} ${warnings === 1 ? "warning" : "warnings"}`)

  const footerTop =
    columns >= 60 ? "j/k move · J/K reorder · n new · d archive" : "j/k · J/K · n · d"
  const footerBottom =
    columns >= 60 ? "s save · u undo · r reload · ? help · q quit" : "s · u · ? · q"

  return (
    <Box flexDirection="column" width={columns} borderStyle="round" borderColor="gray" paddingX={1}>
      <Box justifyContent="space-between">
        <Text bold color="magenta">
          {"☾ "}
          {truncate(bookName, Math.max(10, innerWidth - 24))}
        </Text>
        <Text dimColor>{truncate(status.join(" · "), Math.max(16, innerWidth - 30))}</Text>
      </Box>

      <Box flexDirection="column" marginTop={1}>
        {hasAbove ? <Text dimColor>↑ {start} more</Text> : null}
        {visible.length === 0 ? (
          <Text dimColor>No numbered entries yet. Press n to create one.</Text>
        ) : (
          visible.map((chapter, offset) => {
            const index = start + offset
            const isSelected = index === selected
            const provisional = index + 1
            const moved = chapter.number !== provisional
            const marker = isSelected ? "▸" : " "
            const star = moved ? "*" : " "
            const line = `${marker} ${String(provisional).padStart(3, "0")}${star} ${pad(chapter.bareTitle, titleWidth)}`
            return (
              <Text
                key={chapter.path}
                inverse={isSelected}
                color={isSelected ? "magenta" : undefined}
                bold={isSelected}
              >
                {line}
              </Text>
            )
          })
        )}
        {hasBelow ? (
          <Text dimColor>↓ {Math.max(0, chapters.length - start - visible.length)} more</Text>
        ) : null}
      </Box>

      <Box marginTop={1} minHeight={1}>
        {message ? (
          <Text
            color={messageKind === "error" ? "red" : messageKind === "success" ? "green" : "yellow"}
          >
            {truncate(message, innerWidth)}
          </Text>
        ) : (
          <Text> </Text>
        )}
      </Box>

      <Box flexDirection="column" marginTop={0}>
        <Text dimColor>{truncate(footerTop, innerWidth)}</Text>
        <Text dimColor>{truncate(footerBottom, innerWidth)}</Text>
      </Box>
    </Box>
  )
}
