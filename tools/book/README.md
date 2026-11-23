# book

A small TUI for numbered book notes such as `content/SRS Grimoire/`.

It does two jobs:

1. Reorder, insert and archive chapters while keeping the number in the
   filename, the frontmatter title and the `[ 📜 Entry ]` line in sync.
2. Create a new entry from one of the `content/templates/grimoire-*.md`
   templates, with the status fields, opener and sign-off pre-filled from the
   template and the private phrasebook.

The templates and phrasebook are passed at launch time, so the tool does not
hardcode the grimoire's vocabulary.

## Usage

```bash
npm run book
npm run book -- --book "SRS Grimoire" --templates content/templates
npm run book -- content/templates/grimoire-entry.md content/templates/grimoire-recovery.md
npm run book -- --list
npm run book -- --check
npm run book -- --undo
```

`--templates` may point at a directory or a file and can be repeated. If no
template path is given, `content/templates` is used. Positional paths are
treated as template paths. A positional that looks like a book folder under
`content/` is treated as the book instead.

If `--book` is omitted, the tool looks for the book folders under `content/`
that contain `NNN-*.md` files. A single match is used automatically.

The phrasebook defaults to `grimoire-phrasebook.md` next to the templates. That
file is gitignored in this vault, so the tool falls back to the palette in
`grimoire-entry.md` when it is missing.

## Keys

### Chapter list

| Key                | Action                             |
| ------------------ | ---------------------------------- |
| `j`/`k`, arrows    | move the selection                 |
| `g`/`G`            | first or last entry                |
| `J`/`K`, shift+↑/↓ | move the selected entry up or down |
| `n`                | new entry from a template          |
| `d`                | archive the selected entry         |
| `s`                | save the current order             |
| `u`                | undo the last applied change       |
| `r`                | reload from disk                   |
| `?`                | help and warnings                  |
| `q`                | quit                               |

### New entry form

| Key               | Action                        |
| ----------------- | ----------------------------- |
| `Tab`/`shift+Tab` | next or previous field        |
| arrows, `[`/`]`   | cycle the field's suggestions |
| typing            | replace or edit the value     |
| `Ctrl+P`          | show the generated entry      |
| `Esc`             | cancel                        |

The base template fills the default phase, timeline, mana, vessel, opener and
sign-off. Changing the base replaces those defaults but keeps the title and
position.

## What "save" does

The number of a chapter lives in three places:

- the filename, for `plugins/grimoire-book`
- the frontmatter title, for `plugins/chapter-nav`
- the `[ 📜 Entry ]` line, for readers

On save the tool:

1. validates that the plan covers every chapter exactly once
2. computes the new 3-digit numbers
3. renames through temporary names, so swaps and inserts cannot collide
4. patches only the `title:` and `Entry` lines
5. writes the new entry, if there is one
6. writes an undo journal to `.book/undo.json`

Nothing is committed. Review the result with `git status` and `git diff`.

Archive moves a chapter to `<book>/.archive/` and renumbers the rest. It never
deletes a note.

Undo is refused if any book file changed after the last apply, so newer edits
are protected. Only the most recent apply can be undone.

## Wiki links

Renaming a chapter changes its file slug, which would break wiki links to it.
The tool scans `content/` for links to chapter files. If it finds any, saving is
blocked until they are updated. Links to `index` are fine.

## Development

```bash
npm run book:check     # type-check the tool
npm run book:test      # run the core tests
```

The core logic is in `core/`; the Ink UI is in `ui/`. The renumbering and
template parsing are independent of the terminal UI.
