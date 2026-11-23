import assert from "node:assert/strict"
import test from "node:test"
import { generateEntry } from "./generate"

test("generateEntry writes the frontmatter, log header and template pieces", () => {
  const entry = generateEntry({
    number: 15,
    title: "The Catheter Comes Out",
    phase: "Healing Potion Update",
    timeline: "Day +8",
    subject: "One week",
    alignment: "tired but hopeful",
    mana: "40%",
    vessel: "3/10",
    familiar: "",
    opener: "From the Recovery Cauldron:",
    signoff: "Resting the vessel,",
    postscript: "",
    body: "[Write the entry here.]",
    theme: "witch",
    tags: ["grimoire", "transgender"],
    folderName: "SRS Grimoire",
  })

  assert.equal(entry.fileName, "015-the-catheter-comes-out.md")
  assert.equal(entry.fullTitle, "015 - The Catheter Comes Out")
  assert.match(entry.content, /^---\ntitle: "015 - The Catheter Comes Out"/)
  assert.match(entry.content, /> \*\*\[ 📜 Entry \]\*\* 015/)
  assert.match(entry.content, /> \*\*\[ 🌙 Phase \]\*\* Healing Potion Update/)
  assert.match(entry.content, /> \*\*\[ 🔮 Subject \]\*\* One week/)
  assert.match(entry.content, /> \*\*\[ ⏳ Timeline \]\*\* Day \+8/)
  assert.match(entry.content, /> \*\*\[ 🧭 Alignment \]\*\* tired but hopeful/)
  assert.match(entry.content, /> \*\*\[ 🔋 Mana Level \]\*\* 40%/)
  assert.match(entry.content, /> \*\*\[ 🩹 Vessel Status \]\*\* 3\/10/)
  assert.doesNotMatch(entry.content, /Familiar Duty/)
  assert.match(entry.content, /From the Recovery Cauldron:\n\n\[Write the entry here\.\]/)
  assert.match(entry.content, /_Resting the vessel,_\n\nZumi/)
  assert.match(entry.content, /_Return to \[\[SRS Grimoire\/index\|the Grimoire\]\]\._/)
})

test("generateEntry strips a leading number and keeps optional fields", () => {
  const entry = generateEntry({
    number: 7,
    title: "007 - A Numbered Title",
    phase: "",
    timeline: "",
    subject: "",
    alignment: "",
    mana: "",
    vessel: "",
    familiar: "Miko",
    opener: "",
    signoff: "",
    postscript: "P.S. The familiar is guarding the blanket.",
    body: "",
    theme: "witch",
    tags: ["grimoire"],
    folderName: "Test Book",
  })

  assert.equal(entry.fileName, "007-a-numbered-title.md")
  assert.match(entry.content, /title: "007 - A Numbered Title"/)
  assert.match(entry.content, /> \*\*\[ 🌙 Phase \]\*\* -/)
  assert.match(entry.content, /> \*\*\[ 🐈 Familiar Duty \]\*\* Miko/)
  assert.match(entry.content, /_Until the next casting,_/)
  assert.match(entry.content, /P\.S\. The familiar is guarding the blanket\./)
})
