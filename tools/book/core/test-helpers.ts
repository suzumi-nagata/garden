import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"

const INDEX = `---
title: "Test Book"
theme: witch
tags:
  - grimoire
  - test
---
`

export async function makeTempBook(): Promise<{ root: string; folder: string }> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "garden-book-"))
  const folder = path.join(root, "content", "Test Book")
  await fs.mkdir(folder, { recursive: true })
  await fs.writeFile(path.join(folder, "index.md"), INDEX, "utf8")
  await writeChapter(folder, 1, "First")
  await writeChapter(folder, 2, "Second")
  await writeChapter(folder, 3, "Third")
  return { root, folder }
}

export async function writeChapter(folder: string, number: number, title: string): Promise<string> {
  const padded = String(number).padStart(3, "0")
  const filePath = path.join(folder, `${padded}-${title.toLowerCase()}.md`)
  const content = `---
title: "${padded} - ${title}"
theme: witch
tags:
  - grimoire
---

> **[ 📜 Entry ]** ${padded}
>
> **[ 🌙 Phase ]** Test
>
> **[ ⏳ Timeline ]** Day +${number}
>
> **[ 🔮 Subject ]** ${title}

Body of ${title}.

_Bye,_

Zumi

_Return to [[Test Book/index|the Grimoire]]._
`
  await fs.writeFile(filePath, content, "utf8")
  return filePath
}

export async function cleanup(root: string): Promise<void> {
  await fs.rm(root, { recursive: true, force: true })
}
