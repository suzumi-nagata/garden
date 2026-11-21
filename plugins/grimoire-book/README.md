# grimoire-book

Local Quartz v5 page type that renders every numbered note in a folder as one
continuous "book" page, inside the normal site layout.

Because it is a regular virtual page, it automatically gets the standard
header, left/right sidebars, explorer, search, graph, backlinks, table of
contents, reader mode, and dark mode. Each chapter is wrapped in
`markdown-preview-view`, so the site's prose styling and per-folder theme apply
as usual.

Chapter files must be emitted as `NNN-*.html`, so name the source notes
`001-…`, `002-…`, etc. The folder's `index.html` becomes the prologue when
`includePrologue` is true. The page is generated at `outputSlug`, and the index
page links to it with the `.grimoire-book-button` pill.

## Options

| Option            | Default                                                                      | Description                              |
| ----------------- | ---------------------------------------------------------------------------- | ---------------------------------------- |
| `folder`          | `srs-grimoire`                                                               | Output folder to read chapter pages from |
| `outputSlug`      | `srs-grimoire/book`                                                          | Slug of the generated page               |
| `title`           | `The whole grimoire, in one sitting`                                         | Page title                               |
| `description`     | `Every entry in order, gathered into one page for reading straight through.` | Intro text and meta description          |
| `includePrologue` | `true`                                                                       | Include `index.html` as the prologue     |
| `books`           | —                                                                            | Array of book configurations (see below) |

## More than one book

One plugin instance can build several books. Give each one its own `folder`,
`outputSlug`, and labels:

```yaml
- source: ./plugins/grimoire-book
  enabled: true
  options:
    books:
      - folder: srs-grimoire
        outputSlug: srs-grimoire/book
        title: The whole grimoire, in one sitting
      - folder: sbok
        outputSlug: sbok/book
        title: The whole Sbok in one sitting
```

To add the button to the new folder's index, copy the `.grimoire-book-cta` link
from the grimoire index and point it at the new `outputSlug` (for example,
`href="sbok/book"`).

## Structure

`dist/` is committed as the plugin source, like the other local plugins. The
plugin is configured in `quartz.config.yaml` under `plugins:` with
`source: ./plugins/grimoire-book`. The page type uses the standard `content`
layout, so sidebars and reader mode come from the normal Quartz layout.
