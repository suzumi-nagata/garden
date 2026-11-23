import assert from "node:assert/strict"
import path from "node:path"
import test from "node:test"
import { loadTemplates, parsePhrasebook, parseTemplate } from "./templates"

const TEMPLATE_FIXTURE = `---
title: "{{title}}"
theme: witch
tags:
  - grimoire
---

> **[ 📜 Entry ]** 00X
>
> **[ 🌙 Phase ]** Gathering
>
> **[ ⏳ Timeline ]** Pre-Op Day -X / Day +X
>
> **[ 🔋 Mana Level ]** High / Low
>
> **[ 🩹 Vessel Status ]** Normal / 2/10
>
> **[ 🐈 Familiar Duty ]** Miko / Miso

Write the entry here.

_Bye,_

Zumi

_Return to [[Test Book/index|the Grimoire]]._

%%
Openers: Hello: · Hi:
Sign-offs: Bye, · Later,
P.S. Test postscript.
%%
`

const PHRASEBOOK_FIXTURE = `---
title: "Phrasebook"
---

## Phase ladder

1. **Alpha** - first phase
2. **Beta** - second phase

## Prose openers

### Everyday

- **Hello:** - a greeting.
- **Hi:** - a shorter greeting.

### Pre-op

- **Ready:** - before the thing.

## Sign-offs

### Everyday

- **Bye,**

### Cheeky

- **Later,**

## Postscripts

- **P.S. Test.**
`

test("parseTemplate reads the header, body, sign-off and palette", () => {
  const template = parseTemplate(TEMPLATE_FIXTURE, "/tmp/grimoire-test.md")
  assert.equal(template.name, "test")
  assert.equal(template.theme, "witch")
  assert.deepEqual(template.tags, ["grimoire"])
  assert.equal(template.body, "[Write the entry here.]")
  assert.equal(template.signoff, "Bye,")
  assert.equal(template.returnLink, "_Return to [[Test Book/index|the Grimoire]]._")
  assert.deepEqual(template.defaults.timeline, ["Pre-Op Day -X", "Day +X"])
  assert.deepEqual(template.defaults.mana, ["High", "Low"])
  assert.deepEqual(template.defaults.vessel, ["Normal", "2/10"])
  assert.deepEqual(template.defaults.familiar, ["Miko", "Miso"])
  assert.deepEqual(template.palette.openers, ["Hello:", "Hi:"])
  assert.deepEqual(template.palette.signoffs, ["Bye,", "Later,"])
  assert.deepEqual(template.palette.postscripts, ["P.S. Test postscript."])
})

test("parsePhrasebook keeps the groups and sections", () => {
  const phrasebook = parsePhrasebook(PHRASEBOOK_FIXTURE)
  assert.deepEqual(phrasebook.phases, ["Alpha", "Beta"])
  assert.deepEqual(phrasebook.openers, [
    { group: "Everyday", text: "Hello:" },
    { group: "Everyday", text: "Hi:" },
    { group: "Pre-op", text: "Ready:" },
  ])
  assert.deepEqual(phrasebook.signoffs, [
    { group: "Everyday", text: "Bye," },
    { group: "Cheeky", text: "Later," },
  ])
  assert.deepEqual(phrasebook.postscripts, ["P.S. Test."])
})

test("loadTemplates reads the real template folder", async () => {
  const root = path.resolve(process.cwd())
  const result = await loadTemplates({
    root,
    templatePaths: ["content/templates"],
  })
  assert.deepEqual(
    result.templates.map((template) => template.name),
    ["entry", "pre-op", "ritual", "recovery"],
  )
  assert.ok(result.phrasebook.phases.includes("Gathering the Reagents"))
  assert.equal(result.templates[0].defaults.opener, "To the Keepers of this Tome:")
  assert.equal(result.templates[0].body, "[Write the entry here.]")
  assert.ok(!result.issues.some((issue) => issue.level === "error"))
})
