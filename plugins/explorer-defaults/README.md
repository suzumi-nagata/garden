# explorer-defaults

Local Quartz v5 plugin that adds an expand/collapse-all control to the
explorer:

- **Desktop** — a chevrons button next to the "Explorer" title.
- **Mobile** — a button in the top-right corner of the drawer.
- It offers whichever way the tree is not (expand while anything is folded,
  collapse once everything is open).
- The button and the per-folder chevrons write to the explorer's own
  `fileTree` localStorage store, so the state survives navigation.

The default-open tree itself comes from `folderDefaultState: open` in
`quartz.config.yaml`; upstream's explorer handles that, the saved per-folder
state, the mobile drawer boot state, and the scroll restore natively.

## How it works

`@quartz-community/explorer` renders its tree into the DOM on every nav and
ships markup with nowhere to put a button. The button is applied to the
_rendered_ tree by a MutationObserver on the explorer element — the observer
callback runs in the task that wrote the tree, before the browser paints it, so
the empty tree is never shown.

The injected button does not survive a SPA navigation: micromorph compares
children by index, so an extra node is replaced by whatever the fetched HTML
has in that slot. The plugin re-injects it from its `nav` listener, which runs
right after the morph.

The plugin declares a single component (`ExplorerDefaults`) that renders
`null` — it exists only to contribute an `afterDOMLoaded` script and a
stylesheet. Quartz collects resources from every registered component, so they
ship on every page even though the component is never placed in a layout slot.

`dist/` is committed as the plugin source; there is no build step.
