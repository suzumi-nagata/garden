import { h } from "preact"
import { toHtml } from "hast-util-to-html"

const defaultBook = {
  folder: "srs-grimoire",
  outputSlug: "srs-grimoire/book",
  title: "The whole grimoire, in one sitting",
  description: "Every entry in order, gathered into one page for reading straight through.",
  includePrologue: true,
}

const defaultOptions = { ...defaultBook }

const escapeRegExp = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

const titleOf = (file) => {
  const title = file.data.frontmatter?.title
  if (typeof title === "string" && title.trim().length > 0) return title.trim()
  return String(file.data.slug ?? "")
}

const text = (value) => ({ type: "text", value })

const el = (tagName, properties = {}, children = []) => ({
  type: "element",
  tagName,
  properties,
  children,
})

const prose = (children) =>
  el("div", { className: ["markdown-preview-view", "markdown-rendered"] }, children)

const css = `
.book-page .book-intro {
  margin: 0 0 2rem;
  color: var(--gray);
  font-size: 0.95rem;
}
.book-page .book-toc {
  margin: 0 0 3rem;
  padding: 1.1rem 1.3rem;
  border: 1px solid var(--lightgray);
  border-radius: 12px;
  background: color-mix(in srgb, var(--lightgray), transparent 45%);
}
.book-page .book-toc h2 {
  margin: 0 0 0.7rem;
  color: var(--dark);
  font-family: var(--headerFont);
  font-size: 1rem;
}
.book-page .book-toc ul {
  columns: 2;
  column-gap: 2rem;
  margin: 0;
  padding-left: 0;
  list-style: none;
  font-size: 0.92rem;
}
.book-page .book-toc li {
  margin: 0.2rem 0;
  break-inside: avoid;
}
.book-page .book-toc a {
  color: var(--darkgray);
  text-decoration: none;
}
.book-page .book-toc a:hover {
  color: var(--tertiary);
  text-decoration: underline;
}
.book-page .book-chapter {
  scroll-margin-top: 6rem;
}
.book-page .book-chapter + .book-chapter {
  margin-top: 3.5rem;
  padding-top: 2.5rem;
  border-top: 1px solid var(--lightgray);
}
.book-page .book-chapter > h2 {
  margin: 0 0 1.4rem;
  color: var(--dark);
  font-family: var(--headerFont);
  font-size: clamp(1.35rem, 3.5vw, 1.8rem);
  line-height: 1.2;
  scroll-margin-top: 6rem;
}
.book-page .book-prologue {
  margin-bottom: 1rem;
}
.book-page .book-top {
  display: inline-block;
  margin-top: 1.8rem;
  color: var(--gray);
  font-size: 0.8rem;
  text-decoration: none;
}
.book-page .book-top:hover {
  color: var(--tertiary);
}
.book-page .grimoire-book-cta {
  display: none;
}
@media (max-width: 650px) {
  .book-page .book-toc ul {
    columns: 1;
  }
}
@media print {
  .book-page .book-toc,
  .book-page .book-top {
    display: none !important;
  }
  .book-page .book-chapter + .book-chapter {
    page-break-before: always;
    border-top: none;
    padding-top: 0;
  }
}
`

/**
 * A Quartz page type that renders every numbered note in a folder as one
 * continuous book page inside the normal site frame.
 *
 * Because this is a regular virtual page, it gets the standard header,
 * left/right sidebars, explorer, search, graph, backlinks, table of contents,
 * reader mode, and dark mode for free. Each chapter's parsed content is wrapped
 * in `markdown-preview-view`, so the site's prose styling and per-folder theme
 * apply as usual.
 *
 * Chapter files must be emitted as `NNN-*.html`; the folder's `index.html`
 * becomes the prologue when `includePrologue` is true.
 */
export default function BookPages(userOpts) {
  const opts = { ...defaultOptions, ...(userOpts ?? {}) }
  const books =
    Array.isArray(opts.books) && opts.books.length > 0
      ? opts.books.map((book) => ({ ...defaultBook, ...book }))
      : [opts]

  const BookBody = () => {
    const Component = ({ fileData }) =>
      h("div", {
        class: "book-page",
        dangerouslySetInnerHTML: { __html: String(fileData.bookHtml ?? "") },
      })
    Component.css = css
    return Component
  }

  return {
    name: "BookPage",
    priority: 20,
    match: () => false,
    layout: "content",
    body: BookBody,

    generate({ content }) {
      const pages = []

      for (const book of books) {
        const folder = String(book.folder).replace(/^\/+|\/+$/g, "")
        const prefix = `${folder}/`
        const chapterRe = new RegExp(`^${escapeRegExp(folder)}/(\\d{3})-[^/]+$`)

        const entries = content
          .map(([tree, file]) => ({ tree, file }))
          .filter(
            ({ file }) => typeof file.data.slug === "string" && file.data.slug.startsWith(prefix),
          )

        const indexEntry = entries.find(
          ({ file }) => file.data.slug === `${folder}/index` || file.data.slug === `${folder}/`,
        )

        const chapters = entries
          .map((entry) => {
            const match = chapterRe.exec(entry.file.data.slug)
            return match ? { ...entry, num: match[1] } : null
          })
          .filter(Boolean)
          .sort(
            (a, b) =>
              Number.parseInt(a.num, 10) - Number.parseInt(b.num, 10) ||
              a.file.data.slug.localeCompare(b.file.data.slug),
          )

        if (chapters.length === 0) continue

        const theme = [...(indexEntry ? [indexEntry] : []), ...chapters]
          .map(({ file }) => file.data.frontmatter?.theme)
          .find((value) => typeof value === "string" && value.trim().length > 0)

        const toc = []
        const tocItems = []
        const children = [el("div", { id: "top" })]

        children.push(el("p", { className: ["book-intro"] }, [text(book.description)]))

        if (indexEntry && book.includePrologue) {
          toc.push({ depth: 2, text: "Prologue", slug: "prologue" })
          tocItems.push(el("li", {}, [el("a", { href: "#prologue" }, [text("Prologue")])]))
        }

        for (const chapter of chapters) {
          const title = titleOf(chapter.file)
          toc.push({ depth: 2, text: title, slug: `chapter-${chapter.num}` })
          tocItems.push(el("li", {}, [el("a", { href: `#chapter-${chapter.num}` }, [text(title)])]))
        }

        children.push(
          el("nav", { className: ["book-toc"], "aria-label": "Contents" }, [
            el("h2", {}, [text("Contents")]),
            el("ul", {}, tocItems),
          ]),
        )

        if (indexEntry && book.includePrologue) {
          children.push(
            el("section", { className: ["book-chapter", "book-prologue"] }, [
              el("h2", { id: "prologue" }, [text(`Prologue: ${titleOf(indexEntry.file)}`)]),
              prose(indexEntry.tree.children),
            ]),
          )
        }

        for (const chapter of chapters) {
          children.push(
            el("section", { className: ["book-chapter"] }, [
              el("h2", { id: `chapter-${chapter.num}` }, [text(titleOf(chapter.file))]),
              prose(chapter.tree.children),
              el("a", { className: ["book-top"], href: "#top" }, [text("Back to top")]),
            ]),
          )
        }

        pages.push({
          slug: book.outputSlug,
          title: book.title,
          data: {
            frontmatter: {
              title: book.title,
              description: book.description,
              tags: [],
              ...(theme ? { theme: theme.trim() } : {}),
            },
            // Keep the book out of folder listings and the explorer; the
            // index page's button is the canonical entry point.
            unlisted: true,
            // Feed the standard sidebar TOC component.
            toc,
            collapseToc: true,
            bookHtml: toHtml({ type: "root", children }, { allowDangerousHtml: true }),
          },
        })
      }

      return pages
    },
  }
}
