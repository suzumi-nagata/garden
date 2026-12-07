# Graph (local patch)

A copy of `@quartz-community/graph` 1.0.11 with two small fixes:

1. Theme variables are read from `document.body` instead of
   `document.documentElement`, so body-scoped page themes (like the grimoire's
   moss and plum) colour the graph.
2. Link lines use `--graph-link`, falling back to `--lightgray`, so
   connections are visible on parchment instead of vanishing into `--lightgray`.

The folder-index slug fix that used to be patch 1 is upstream since graph
1.0.7, which reads the current page from `<body data-slug>` itself. The
component code is otherwise untouched. Re-copy `dist/` from a newer community
release and re-apply those two replacements when upgrading.
