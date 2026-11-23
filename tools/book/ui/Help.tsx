import { Box, Text, useInput } from "ink"
import type { Issue } from "../core/types"
import { truncate } from "./common"

export interface HelpProps {
  bookName: string
  templatePaths: string[]
  phrasebookPath: string | null
  issues: Issue[]
  columns: number
  rows: number
  onClose: () => void
}

export function Help(props: HelpProps) {
  useInput((_input, key) => {
    if (key.ctrl || key.meta) return
    props.onClose()
  })

  const innerWidth = Math.max(20, props.columns - 6)
  const visibleIssues = props.issues.slice(0, Math.max(2, Math.min(8, props.rows - 18)))

  return (
    <Box
      flexDirection="column"
      width={props.columns}
      borderStyle="round"
      borderColor="gray"
      paddingX={1}
    >
      <Text bold color="magenta">
        ☾ Keys
      </Text>

      <Box flexDirection="column" marginTop={1}>
        <Text>j/k or ↑/↓ move the selection</Text>
        <Text>J/K or ⇧↑/↓ reorder the selected entry</Text>
        <Text>g/G first or last entry</Text>
        <Text>n new entry from a template</Text>
        <Text>d archive the selected entry</Text>
        <Text>s save the current order</Text>
        <Text>u undo the last applied change</Text>
        <Text>r reload from disk, ? help, q quit</Text>
      </Box>

      <Box flexDirection="column" marginTop={1}>
        <Text bold color="magenta">
          ☾ New entry
        </Text>
        <Text>Tab/⇧Tab next or previous field</Text>
        <Text>←/→ or [/] cycle a field's suggestions</Text>
        <Text>type to replace or edit the value</Text>
        <Text>Ctrl+P preview, Esc cancel</Text>
      </Box>

      <Box flexDirection="column" marginTop={1}>
        <Text dimColor>Book: {truncate(props.bookName, innerWidth - 10)}</Text>
        <Text dimColor>Templates: {truncate(props.templatePaths.join(", "), innerWidth - 15)}</Text>
        <Text dimColor>
          Phrasebook:{" "}
          {truncate(props.phrasebookPath ?? "(not found, using template palette)", innerWidth - 16)}
        </Text>
      </Box>

      {visibleIssues.length > 0 ? (
        <Box flexDirection="column" marginTop={1}>
          <Text bold color="yellow">
            ☾ Warnings
          </Text>
          {visibleIssues.map((issue, index) => (
            <Text
              key={`${issue.message}-${index}`}
              color={
                issue.level === "error" ? "red" : issue.level === "warning" ? "yellow" : "gray"
              }
            >
              {truncate(`${issue.level === "error" ? "✖" : "⚠"} ${issue.message}`, innerWidth)}
            </Text>
          ))}
        </Box>
      ) : null}

      <Box marginTop={1}>
        <Text dimColor>Press any key to close.</Text>
      </Box>
    </Box>
  )
}
