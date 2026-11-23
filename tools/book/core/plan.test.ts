import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import test from "node:test"
import { findChapterLinks, readBook } from "./book"
import { generateEntry } from "./generate"
import { applyPlan, buildPlan, undoLast } from "./plan"
import { cleanup, makeTempBook } from "./test-helpers"

test("reorder renumbers filenames, titles and entry lines, and undo restores", async () => {
  const { root, folder } = await makeTempBook()
  try {
    const book = await readBook(root, "Test Book")
    const [first, second, third] = book.chapters
    const plan = buildPlan({ book, order: [third, first, second] })

    assert.deepEqual(
      plan.order.map((item) => item.targetNumber),
      [1, 2, 3],
    )
    assert.deepEqual(
      plan.order.map((item) => item.targetFileName),
      ["001-third.md", "002-first.md", "003-second.md"],
    )

    await applyPlan(plan)
    const reordered = await readBook(root, "Test Book")
    assert.deepEqual(
      reordered.chapters.map((chapter) => chapter.bareTitle),
      ["Third", "First", "Second"],
    )
    assert.deepEqual(
      reordered.chapters.map((chapter) => chapter.paddedNumber),
      ["001", "002", "003"],
    )

    const thirdRaw = await fs.readFile(reordered.chapters[0].path, "utf8")
    assert.match(thirdRaw, /title: "001 - Third"/)
    assert.match(thirdRaw, /> \*\*\[ 📜 Entry \]\*\* 001/)

    const undone = await undoLast(root)
    assert.equal(undone.restored, 3)

    const restored = await readBook(root, "Test Book")
    assert.deepEqual(
      restored.chapters.map((chapter) => chapter.bareTitle),
      ["First", "Second", "Third"],
    )
    const names = (await fs.readdir(folder)).filter((name) => /^\d{3}-/.test(name)).sort()
    assert.deepEqual(names, ["001-first.md", "002-second.md", "003-third.md"])
  } finally {
    await cleanup(root)
  }
})

test("insert creates a new numbered file and shifts later entries", async () => {
  const { root, folder } = await makeTempBook()
  try {
    const book = await readBook(root, "Test Book")
    const generated = generateEntry({
      number: 2,
      title: "Inserted",
      phase: "Test",
      timeline: "Day +1",
      subject: "",
      alignment: "",
      mana: "",
      vessel: "",
      familiar: "",
      opener: "Hello:",
      signoff: "Bye,",
      postscript: "",
      body: "[Write the entry here.]",
      theme: "witch",
      tags: ["grimoire"],
      folderName: "Test Book",
    })

    const plan = buildPlan({
      book,
      order: book.chapters,
      newEntry: {
        position: 1,
        fileName: generated.fileName,
        content: generated.content,
        title: generated.fullTitle,
      },
    })
    assert.equal(plan.newFile?.fileName, "002-inserted.md")

    await applyPlan(plan)
    const updated = await readBook(root, "Test Book")
    assert.deepEqual(
      updated.chapters.map((chapter) => chapter.bareTitle),
      ["First", "Inserted", "Second", "Third"],
    )
    assert.deepEqual(
      updated.chapters.map((chapter) => chapter.number),
      [1, 2, 3, 4],
    )
    assert.ok((await fs.readdir(folder)).includes("002-inserted.md"))

    await undoLast(root)
    const restored = await readBook(root, "Test Book")
    assert.deepEqual(
      restored.chapters.map((chapter) => chapter.bareTitle),
      ["First", "Second", "Third"],
    )
    assert.ok(!(await fs.readdir(folder)).includes("002-inserted.md"))
  } finally {
    await cleanup(root)
  }
})

test("archive moves a chapter to .archive and renumbers the rest", async () => {
  const { root, folder } = await makeTempBook()
  try {
    const book = await readBook(root, "Test Book")
    const [first, second, third] = book.chapters
    const plan = buildPlan({ book, order: [first, third], archives: [second] })
    assert.equal(plan.archives.length, 1)

    await applyPlan(plan)
    const updated = await readBook(root, "Test Book")
    assert.deepEqual(
      updated.chapters.map((chapter) => chapter.bareTitle),
      ["First", "Third"],
    )
    assert.deepEqual(
      updated.chapters.map((chapter) => chapter.paddedNumber),
      ["001", "002"],
    )
    assert.deepEqual(await fs.readdir(path.join(folder, ".archive")), ["002-second.md"])

    await undoLast(root)
    const restored = await readBook(root, "Test Book")
    assert.deepEqual(
      restored.chapters.map((chapter) => chapter.bareTitle),
      ["First", "Second", "Third"],
    )
    await assert.rejects(() => fs.readdir(path.join(folder, ".archive")))
  } finally {
    await cleanup(root)
  }
})

test("undo refuses when a file changed after apply", async () => {
  const { root } = await makeTempBook()
  try {
    const book = await readBook(root, "Test Book")
    const [first, second, third] = book.chapters
    await applyPlan(buildPlan({ book, order: [third, first, second] }))

    const changed = await readBook(root, "Test Book")
    await fs.appendFile(changed.chapters[0].path, "\nAn edit after apply.\n")
    await assert.rejects(() => undoLast(root), /changed since the last apply/)
  } finally {
    await cleanup(root)
  }
})

test("applyPlan refuses a stale plan", async () => {
  const { root } = await makeTempBook()
  try {
    const book = await readBook(root, "Test Book")
    const [first, second, third] = book.chapters
    const plan = buildPlan({ book, order: [third, first, second] })
    await fs.appendFile(first.path, "\nAn edit after planning.\n")
    await assert.rejects(() => applyPlan(plan), /changed on disk/)

    const unchanged = await readBook(root, "Test Book")
    assert.deepEqual(
      unchanged.chapters.map((chapter) => chapter.bareTitle),
      ["First", "Second", "Third"],
    )
  } finally {
    await cleanup(root)
  }
})

test("buildPlan refuses a plan that omits a chapter", async () => {
  const { root } = await makeTempBook()
  try {
    const book = await readBook(root, "Test Book")
    assert.throws(
      () => buildPlan({ book, order: [book.chapters[0]] }),
      /every chapter exactly once/,
    )
  } finally {
    await cleanup(root)
  }
})

test("findChapterLinks finds links to chapter slugs", async () => {
  const { root } = await makeTempBook()
  try {
    await fs.writeFile(
      path.join(root, "content", "Other.md"),
      "See [[Test Book/002-second|the second entry]].\n",
      "utf8",
    )
    const book = await readBook(root, "Test Book")
    const links = await findChapterLinks(book)
    assert.equal(links.length, 1)
    assert.equal(links[0].chapterSlug, "002-second")
    assert.equal(links[0].line, 1)
  } finally {
    await cleanup(root)
  }
})
