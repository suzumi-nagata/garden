import { useState } from "react"
import { Box, Text, useInput } from "ink"
import type { Plan } from "../core/types"
import { clamp, padNumber } from "../core/text"
import { truncate } from "./common"

export interface PlanScreenProps {
  plan: Plan
  previewContent?: string
  columns: number
  rows: number
  busy: boolean
  message: string | null
  messageKind: "info" | "success" | "error"
  onApply: () => void
  onCancel: () => void
}

export function PlanScreen(props: PlanScreenProps) {
  const { plan, previewContent, columns, rows, busy } = props
  const [scroll, setScroll] = useState(0)

  const summary = plan.summary.slice(0, 5)
  const innerWidth = Math.max(20, columns - 6)

  const finalOrder: Array<{
    number: number
    title: string
    isNew: boolean
    changed: boolean
  }> = []
  {
    const total = plan.order.length + (plan.newFile ? 1 : 0)
    let orderIndex = 0
    for (let slot = 0; slot < total; slot += 1) {
      if (plan.newFile && slot === plan.newFile.position) {
        finalOrder.push({
          number: slot + 1,
          title: plan.newFile.title,
          isNew: true,
          changed: true,
        })
        continue
      }
      const item = plan.order[orderIndex]
      orderIndex += 1
      if (!item) continue
      finalOrder.push({
        number: item.targetNumber,
        title: item.chapter.bareTitle,
        isNew: false,
        changed: item.pathChanged || item.contentChanged,
      })
    }
  }

  const bodyLines = previewContent
    ? previewContent.split("\n")
    : finalOrder.map(
        (item) =>
          `${item.isNew ? "+" : item.changed ? "*" : " "} ${padNumber(item.number)}  ${item.title}`,
      )

  const contentHeight = Math.max(4, rows - summary.length - 9)
  const maxScroll = Math.max(0, bodyLines.length - contentHeight)
  const offset = clamp(scroll, 0, maxScroll)
  const visible = bodyLines.slice(offset, offset + contentHeight)

  useInput((input, key) => {
    if (busy) return
    if (key.ctrl || key.meta) return
    if (input === "s" || key.return) {
      props.onApply()
      return
    }
    if (key.escape || input === "q" || input === "n") {
      props.onCancel()
      return
    }
    if (key.upArrow || input === "k") {
      setScroll(clamp(offset - 1, 0, maxScroll))
      return
    }
    if (key.downArrow || input === "j") {
      setScroll(clamp(offset + 1, 0, maxScroll))
      return
    }
    if (key.pageUp) {
      setScroll(clamp(offset - contentHeight, 0, maxScroll))
      return
    }
    if (key.pageDown) {
      setScroll(clamp(offset + contentHeight, 0, maxScroll))
      return
    }
    if (key.home || input === "g") {
      setScroll(0)
      return
    }
    if (key.end || input === "G") {
      setScroll(maxScroll)
    }
  })

  return (
    <Box
      flexDirection="column"
      width={columns}
      borderStyle="round"
      borderColor={busy ? "yellow" : "magenta"}
      paddingX={1}
    >
      <Box justifyContent="space-between">
        <Text bold color="magenta">
          ☾ Pending changes
        </Text>
        <Text dimColor>
          {busy
            ? "working…"
            : previewContent
              ? `${bodyLines.length} lines`
              : `${finalOrder.length} entries`}
        </Text>
      </Box>

      <Box flexDirection="column" marginTop={1}>
        {summary.map((line, index) => (
          <Text key={`${line}-${index}`} color={index === 0 ? "yellow" : undefined}>
            {truncate(line, innerWidth)}
          </Text>
        ))}
      </Box>

      <Box
        flexDirection="column"
        marginTop={1}
        borderStyle="single"
        borderColor="gray"
        paddingX={1}
      >
        {visible.map((line, index) => {
          const lineNumber = offset + index + 1
          const isNew = line.startsWith("+")
          const isChanged = line.startsWith("*")
          const width = previewContent ? Math.max(10, innerWidth - 6) : Math.max(10, innerWidth - 2)
          return (
            <Box key={lineNumber}>
              {previewContent ? <Text dimColor>{String(lineNumber).padStart(3, "0")} </Text> : null}
              <Text color={isNew ? "green" : isChanged ? "yellow" : undefined}>
                {truncate(line, width)}
              </Text>
            </Box>
          )
        })}
        {visible.length === 0 ? <Text dimColor>(empty)</Text> : null}
      </Box>

      <Box minHeight={1}>
        {props.message ? (
          <Text
            color={
              props.messageKind === "error"
                ? "red"
                : props.messageKind === "success"
                  ? "green"
                  : "yellow"
            }
          >
            {truncate(props.message, innerWidth)}
          </Text>
        ) : (
          <Text> </Text>
        )}
      </Box>

      <Box justifyContent="space-between">
        <Text dimColor>
          {truncate(
            busy ? "Applying changes…" : "s/Enter apply · Esc cancel · j/k scroll",
            innerWidth - 16,
          )}
        </Text>
        <Text dimColor>
          {offset + 1}-{Math.min(offset + contentHeight, bodyLines.length)} / {bodyLines.length}
        </Text>
      </Box>
    </Box>
  )
}
