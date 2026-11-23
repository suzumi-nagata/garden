import { Box, Text, useInput } from "ink"
import { truncate } from "./common"

export interface ConfirmProps {
  title: string
  message: string
  detail?: string
  columns: number
  onYes: () => void
  onNo: () => void
}

export function Confirm(props: ConfirmProps) {
  useInput((input, key) => {
    if (key.ctrl || key.meta) return
    if (input === "y" || input === "Y") {
      props.onYes()
      return
    }
    if (input === "n" || input === "N" || key.escape || input === "q") {
      props.onNo()
    }
  })

  const innerWidth = Math.max(20, props.columns - 6)
  return (
    <Box
      flexDirection="column"
      width={props.columns}
      borderStyle="round"
      borderColor="yellow"
      paddingX={1}
    >
      <Text bold color="yellow">
        ☾ {props.title}
      </Text>
      <Box marginTop={1}>
        <Text>{truncate(props.message, innerWidth)}</Text>
      </Box>
      {props.detail ? (
        <Box marginTop={1}>
          <Text dimColor>{truncate(props.detail, innerWidth)}</Text>
        </Box>
      ) : null}
      <Box marginTop={1}>
        <Text dimColor>y yes · n/Esc no</Text>
      </Box>
    </Box>
  )
}
