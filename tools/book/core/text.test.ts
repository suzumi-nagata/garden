import assert from "node:assert/strict"
import test from "node:test"
import {
  leadingNumber,
  normalizeTitle,
  padNumber,
  patchChapterContent,
  patchEntryNumber,
  patchTitleNumber,
  slugify,
  stripLeadingNumber,
} from "./text"

test("padNumber pads to three digits", () => {
  assert.equal(padNumber(7), "007")
  assert.equal(padNumber(123), "123")
})

test("leading number helpers", () => {
  assert.equal(leadingNumber("015 - Foo"), 15)
  assert.equal(leadingNumber("Foo"), null)
  assert.equal(stripLeadingNumber("015 - Foo"), "Foo")
  assert.equal(normalizeTitle("015 - Foo"), "Foo")
  assert.equal(normalizeTitle("Foo"), "Foo")
})

test("slugify makes safe filenames", () => {
  assert.equal(slugify("The Shopping List of Becoming"), "the-shopping-list-of-becoming")
  assert.equal(slugify("015 - Ação & Café"), "acao-cafe")
  assert.equal(slugify(""), "untitled")
})

test("patchTitleNumber changes only the title number", () => {
  const raw = '---\ntitle: "015 - Old"\ntheme: witch\n---\n'
  const result = patchTitleNumber(raw, "Old", 16)
  assert.equal(result.changed, true)
  assert.equal(result.text, '---\ntitle: "016 - Old"\ntheme: witch\n---\n')
})

test("patchTitleNumber does nothing when the title is already right", () => {
  const raw = '---\ntitle: "015 - Old"\ntheme: witch\n---\n'
  const result = patchTitleNumber(raw, "Old", 15)
  assert.equal(result.changed, false)
  assert.equal(result.text, raw)
})

test("patchEntryNumber changes only the entry line", () => {
  const raw = "> **[ 📜 Entry ]** 015\n\nBody 015 stays.\n"
  const result = patchEntryNumber(raw, 16)
  assert.equal(result.changed, true)
  assert.equal(result.text, "> **[ 📜 Entry ]** 016\n\nBody 015 stays.\n")
})

test("patchChapterContent patches both numbers", () => {
  const raw =
    '---\ntitle: "015 - Old"\ntheme: witch\n---\n\n> **[ 📜 Entry ]** 015\n\nBody 015 stays.\n'
  const result = patchChapterContent(raw, "Old", 16)
  assert.equal(
    result.text,
    '---\ntitle: "016 - Old"\ntheme: witch\n---\n\n> **[ 📜 Entry ]** 016\n\nBody 015 stays.\n',
  )
})
