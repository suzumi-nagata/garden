import { useState } from "react"
import { Box, Text, useInput } from "ink"
import type { Book, Chapter, Draft, Phrasebook, Template } from "../core/types"
import { templateDefaults } from "../core/templates"
import { clamp, padNumber, slugify, unique } from "../core/text"
import { pad, truncate } from "./common"

type FieldKey =
  | "templateIndex"
  | "title"
  | "positionText"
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

type FieldKind = "template" | "text" | "suggestion" | "position"

interface FieldDefinition {
  key: FieldKey
  label: string
  kind: FieldKind
  suggestions: string[]
}

export interface EntryFormProps {
  templates: Template[]
  phrasebook: Phrasebook
  book: Book
  order: Chapter[]
  draft: Draft
  columns: number
  rows: number
  onChange: (draft: Draft) => void
  onPreview: (draft: Draft) => string | null
  onCancel: () => void
}

export function EntryForm(props: EntryFormProps) {
  const { templates, phrasebook, draft, columns, rows } = props
  const [focus, setFocus] = useState(1)
  const [error, setError] = useState<string | null>(null)
  const [typed, setTyped] = useState<Set<FieldKey>>(new Set())

  const template = templates[draft.templateIndex]
  const maxPosition = props.order.length
  const parsedPosition = Number.parseInt(draft.positionText, 10)
  const insertIndex = Number.isFinite(parsedPosition) ? clamp(parsedPosition, 0, maxPosition) : 0

  const fields: FieldDefinition[] = [
    {
      key: "templateIndex",
      label: "Base",
      kind: "template",
      suggestions: templates.map((item) => item.label),
    },
    { key: "title", label: "Title", kind: "text", suggestions: [] },
    { key: "positionText", label: "Position", kind: "position", suggestions: [] },
    {
      key: "phase",
      label: "Phase",
      kind: "suggestion",
      suggestions: phrasebook.phases,
    },
    {
      key: "timeline",
      label: "Timeline",
      kind: "suggestion",
      suggestions: unique(template?.defaults.timeline ?? []),
    },
    { key: "subject", label: "Subject", kind: "text", suggestions: [] },
    {
      key: "alignment",
      label: "Alignment",
      kind: "suggestion",
      suggestions: unique(template?.defaults.alignment ?? []),
    },
    {
      key: "mana",
      label: "Mana",
      kind: "suggestion",
      suggestions: unique(template?.defaults.mana ?? []),
    },
    {
      key: "vessel",
      label: "Vessel",
      kind: "suggestion",
      suggestions: unique(template?.defaults.vessel ?? []),
    },
    {
      key: "familiar",
      label: "Familiar",
      kind: "suggestion",
      suggestions: unique([
        "",
        ...(template?.defaults.familiar.length
          ? template.defaults.familiar
          : ["Miko", "Miso", "meimei"]),
      ]),
    },
    {
      key: "opener",
      label: "Opener",
      kind: "suggestion",
      suggestions: ["", ...phrasebook.openers.map((phrase) => phrase.text)],
    },
    {
      key: "signoff",
      label: "Sign-off",
      kind: "suggestion",
      suggestions: ["", ...phrasebook.signoffs.map((phrase) => phrase.text)],
    },
    {
      key: "postscript",
      label: "P.S.",
      kind: "suggestion",
      suggestions: ["", ...phrasebook.postscripts],
    },
  ]

  function update(next: Draft) {
    setError(null)
    props.onChange(next)
  }

  function setField(key: FieldKey, value: string) {
    if (key === "templateIndex") return
    update({ ...draft, [key]: value })
  }

  function changeTemplate(nextIndex: number) {
    if (templates.length === 0) return
    const index = ((nextIndex % templates.length) + templates.length) % templates.length
    const nextTemplate = templates[index]
    const defaults = templateDefaults(nextTemplate, phrasebook)
    setTyped(new Set())
    update({ ...draft, templateIndex: index, ...defaults })
  }

  function cycle(field: FieldDefinition, direction: number) {
    if (field.kind === "template") {
      changeTemplate(draft.templateIndex + direction)
      return
    }
    if (field.kind === "position") {
      const next = clamp(insertIndex + direction, 0, maxPosition)
      setField("positionText", String(next))
      return
    }
    if (field.suggestions.length === 0) return
    const value = String(draft[field.key] ?? "")
    const current = field.suggestions.indexOf(value)
    const next =
      current === -1
        ? direction > 0
          ? 0
          : field.suggestions.length - 1
        : (current + direction + field.suggestions.length) % field.suggestions.length
    setField(field.key, field.suggestions[next])
    setTyped((previous) => {
      const updated = new Set(previous)
      updated.delete(field.key)
      return updated
    })
  }

  function preview() {
    if (templates.length === 0) {
      setError("No templates loaded. Restart with --templates <dir>.")
      return
    }
    if (!draft.title.trim()) {
      setError("Give the entry a title first.")
      return
    }
    const message = props.onPreview(draft)
    if (message) setError(message)
  }

  useInput((input, key) => {
    if (key.ctrl) {
      if (input === "p" || input === "s") preview()
      return
    }
    if (key.meta) return
    if (key.escape) {
      props.onCancel()
      return
    }
    if (key.return) {
      if (focus === fields.length - 1) preview()
      else setFocus((focus + 1) % fields.length)
      return
    }
    if (key.tab) {
      setFocus(
        key.shift ? (focus - 1 + fields.length) % fields.length : (focus + 1) % fields.length,
      )
      return
    }
    if (key.upArrow) {
      setFocus((focus - 1 + fields.length) % fields.length)
      return
    }
    if (key.downArrow) {
      setFocus((focus + 1) % fields.length)
      return
    }

    const field = fields[focus]
    if (key.leftArrow || input === "[") {
      cycle(field, -1)
      return
    }
    if (key.rightArrow || input === "]") {
      cycle(field, 1)
      return
    }

    if (key.backspace || key.delete) {
      if (field.kind === "template") return
      const value = String(draft[field.key] ?? "")
      if (field.kind === "suggestion" && !typed.has(field.key)) {
        setField(field.key, "")
        setTyped((previous) => new Set(previous).add(field.key))
      } else {
        setField(field.key, value.slice(0, -1))
      }
      return
    }

    const printable = input.replace(/[\u0000-\u001f\u007f]/g, "")
    if (!printable) return

    if (field.kind === "template") {
      const digit = Number.parseInt(printable, 10)
      if (Number.isFinite(digit) && digit >= 1 && digit <= templates.length) {
        changeTemplate(digit - 1)
      }
      return
    }
    if (field.kind === "position") {
      const digits = printable.replace(/\D/g, "")
      if (!digits) return
      const next = `${draft.positionText}${digits}`.replace(/^0+(?=\d)/, "").slice(0, 3)
      setField("positionText", next)
      return
    }

    const value = String(draft[field.key] ?? "")
    if (field.kind === "suggestion" && !typed.has(field.key)) {
      setField(field.key, printable)
      setTyped((previous) => new Set(previous).add(field.key))
    } else {
      setField(field.key, `${value}${printable}`)
    }
  })

  const innerWidth = Math.max(24, columns - 6)
  const labelWidth = 10
  const hintWidth = 7
  const valueWidth = Math.max(14, innerWidth - labelWidth - hintWidth - 2)
  const number = insertIndex + 1
  const fileName = `${padNumber(number)}-${slugify(draft.title || "untitled")}.md`

  const positionLabel =
    maxPosition === 0
      ? "at the beginning"
      : insertIndex === 0
        ? "at the beginning"
        : insertIndex >= maxPosition
          ? "at the end"
          : `after ${padNumber(insertIndex)} - ${truncate(props.order[insertIndex - 1].bareTitle, 24)}`

  const visibleCount = Math.max(4, rows - 11)
  const needsScroll = fields.length > visibleCount
  const listHeight = needsScroll ? Math.max(1, visibleCount - 2) : visibleCount
  const start = clamp(
    focus - Math.floor(listHeight / 2),
    0,
    Math.max(0, fields.length - listHeight),
  )
  const hasAbove = start > 0
  const hasBelow = start + listHeight < fields.length
  const visibleFields = fields.slice(start, start + listHeight)

  const focusedField = fields[focus]
  const focusedValue = valueOf(focusedField, draft, insertIndex, positionLabel)

  function valueOf(
    field: FieldDefinition,
    current: Draft,
    currentIndex: number,
    positionText: string,
  ): string {
    if (field.kind === "template") {
      return templates[current.templateIndex]?.label ?? "none"
    }
    if (field.kind === "position") {
      return `#${currentIndex + 1}  ${positionText}`
    }
    return String(current[field.key] ?? "")
  }

  const suggestionHint = (() => {
    if (focusedField.kind === "template") return "1-4 or ←/→"
    if (focusedField.kind === "position") return "type a number"
    if (focusedField.suggestions.length === 0) return "type to edit"
    const current = focusedField.suggestions.indexOf(focusedValue)
    return `${current === -1 ? "custom" : `${current + 1}/${focusedField.suggestions.length}`} · ←/→`
  })()

  const hint = (() => {
    if (focusedField.kind === "template") {
      return "Choose the base template. It fills the status, opener and sign-off defaults."
    }
    if (focusedField.kind === "position") {
      return "Where the new entry goes. The entries after it shift down by one."
    }
    if (focusedField.suggestions.length === 0) {
      return "Type to edit. Backspace deletes."
    }
    const choices = focusedField.suggestions
      .map((value) => (value === "" ? "(none)" : value))
      .slice(0, 5)
      .join(" · ")
    return `Suggestions: ${choices}${focusedField.suggestions.length > 5 ? " · …" : ""}`
  })()

  return (
    <Box flexDirection="column" width={columns} borderStyle="round" borderColor="gray" paddingX={1}>
      <Box justifyContent="space-between">
        <Text bold color="magenta">
          ☾ New entry
        </Text>
        <Text dimColor>{truncate(fileName, Math.max(12, innerWidth - 20))}</Text>
      </Box>

      <Box flexDirection="column" marginTop={1}>
        {hasAbove ? <Text dimColor>↑ {start} more fields</Text> : null}
        {visibleFields.map((field, offset) => {
          const index = start + offset
          const isFocused = index === focus
          const value = valueOf(field, draft, insertIndex, positionLabel)
          const shown = value === "" ? "(none)" : value
          const decorated = isFocused
            ? field.kind === "text" || field.kind === "position"
              ? `${shown}▌`
              : `‹ ${shown} ›`
            : shown
          const current = field.suggestions.indexOf(value)
          const counter =
            isFocused &&
            field.kind !== "template" &&
            field.kind !== "position" &&
            field.suggestions.length > 1
              ? current === -1
                ? "custom"
                : `${current + 1}/${field.suggestions.length}`
              : ""
          return (
            <Box key={field.key}>
              <Text color={isFocused ? "magenta" : "gray"}>
                {isFocused ? "▸ " : "  "}
                {field.label.padEnd(labelWidth)}
              </Text>
              <Text inverse={isFocused} color={isFocused ? "magenta" : undefined}>
                {pad(decorated, valueWidth)}
              </Text>
              <Text dimColor>{counter ? ` ${counter}` : ""}</Text>
            </Box>
          )
        })}
        {hasBelow ? <Text dimColor>↓ {fields.length - start - listHeight} more fields</Text> : null}
      </Box>

      <Box flexDirection="column" marginTop={1}>
        <Text dimColor>{truncate(hint, innerWidth)}</Text>
        {error ? <Text color="red">{truncate(error, innerWidth)}</Text> : <Text> </Text>}
      </Box>

      <Box marginTop={0}>
        <Text dimColor>
          {truncate("Tab field · ←/→ suggestion · Ctrl+P preview · Esc cancel", innerWidth)}
        </Text>
      </Box>
      <Text dimColor>{truncate(suggestionHint, innerWidth)}</Text>
    </Box>
  )
}
