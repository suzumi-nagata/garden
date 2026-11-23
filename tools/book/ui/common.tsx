import React from "react"
import { Text } from "ink"

export function truncate(text: string, width: number): string {
  if (width <= 0) return ""
  if (text.length <= width) return text
  if (width === 1) return "…"
  return `${text.slice(0, width - 1)}…`
}

export function pad(text: string, width: number): string {
  return truncate(text, width).padEnd(width)
}

export function KeyBar(props: { children: React.ReactNode }) {
  return <Text dimColor>{props.children}</Text>
}

export function Rule(props: { width: number }) {
  return <Text dimColor>{"─".repeat(Math.max(0, props.width))}</Text>
}
