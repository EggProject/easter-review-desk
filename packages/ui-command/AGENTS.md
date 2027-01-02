# @easter-review-desk/ui-command

The shared command palette of the web application and the Chrome extension. It
owns the search text and wraps the headless `Autocomplete` of `effect/ui/kit` in
inline mode for filtering, highlighting and keyboard selection, and the kit
`Dialog` for the dialog around it. The search field uses the shared
`InputGroup` from `@easter-review-desk/ui-input-group/input-group`. The package
has no copy of its own: every label, placeholder and message comes from the
caller already translated.

## Public entry

`@easter-review-desk/ui-command/command` exports:

- `Command`, a headless `Html.component`. It takes `CommandProps`: `items`
  (one `AutocompleteItem` per option with `value`, `label`, optional `group` and
  optional `disabled`), optional `filter` (default `"contains"`, or `"none"`
  when the caller filters `items` itself) and optional `locale`. The search
  text lives in its Model and starts empty. Its `onEmit` receives the typed
  `CommandEvents`: `QueryChanged` (`query`) on every edit of the search field
  and `Picked` (`value`) when an option is chosen with Enter or a click. The
  options are matched against each item's `label`. Opening the palette highlights
  the first available command. The up and down arrows skip disabled and
  filtered items. Enter and a pointer click each activate a match
  once, including an exact match that leaves the search text unchanged. The `view` closure receives:
  - `query`: the current search text, for a controlled field.
  - `root(element)`: the root container (`data-slot="command"`).
  - `input(element)`: decorates an `InputGroupInput` element with the combobox
    behavior and `data-slot="command-input"`.
  - `inputAddon(element)` focuses the input when the user clicks the search icon.
  - `list(element)`: the listbox (`data-slot="command-list"`).
  - `empty(element)`: the live region whose children show while no item
    matches (`data-slot="command-empty"`).
  - `group({ element, group })` and `groupLabel({ element, group })`: a group
    and its heading. A group whose `group` key has no matching shown item gets
    the `hidden` attribute.
  - `item({ element, value })`: one option; an option whose `value` is not in
    the filtered list gets the `hidden` attribute.
- `CommandEvents` and `CommandProps`: the schema and type exports.
- `CommandInput(h, command, { placeholder })`: the search field wrapper
  (`data-slot="command-input-wrapper"`) around the shared `InputGroup`, its
  `InputGroupAddon` with the search icon and the combobox input.
- `CommandList(h, command, { label })`: the list of options. The caller
  supplies the translated accessible `label`.
- `CommandEmpty(h, command)`: the empty-state message container; add the
  translated message as children.
- `CommandGroup(h, command, { group, heading })`: a group with its heading;
  add the options as children. Every item in `Command`'s `items` for the group
  must carry the same `group` key.
- `CommandItem(h, command, { value })`: one option whose children are its
  visible text. The matching item's `label` in `Command`'s `items` should be
  the same translated text.
- `CommandDialog(h, { props, onEmit, children })`: wraps the kit `Dialog`
  around the caller's content. `CommandDialogProps` requires `open`, `title`
  and `description`; title and description are drawn in a visually hidden
  header so the dialog is named and described. `onEmit` receives
  `RequestedClose` (`reason`, a kit `DialogDismissReason`) and `Settled`
  (`open`). The caller owns `open` and decides whether a close request closes
  the dialog, for example by ignoring `"escape-key"`. `CommandDialogEvents`
  and `CommandDialogProps` are also exported. Escape, outside presses, the
  focus trap and returning focus stay in the kit dialog.
- `CommandParts`: the parts type passed to the `h`-first helpers.

## Usage

```ts
CommandDialog(h, {
  props: {
    open: model.paletteOpen,
    title: strings.palette,
    description: strings.commandSearch
  },
  onEmit: {
    RequestedClose: ({ reason }) => Message.RequestedClosePalette({ reason }),
    Settled: ({ open }) => Message.SettledPalette({ open })
  },
  children: Command(h, {
    props: { items },
    onEmit: {
      QueryChanged: ({ query }) => Message.ChangedQuery({ query }),
      Picked: ({ value }) => Message.PickedCommand({ value })
    },
    view: (command) =>
      command.root(h.div).children(
        CommandInput(h, command, { placeholder: strings.search }),
        CommandList(h, command, { label: strings.suggestions }).children(
          CommandEmpty(h, command).children(strings.empty),
          CommandGroup(h, command, {
            group: "navigation",
            heading: strings.navigation
          }).children(
            CommandItem(h, command, { value: strings.inbox }).children(
              strings.inbox
            ),
            CommandItem(h, command, { value: strings.decisions }).children(
              strings.decisions
            )
          )
        )
      )
  })
})
```

With `items` such as
`[{ value: strings.inbox, label: strings.inbox, group: "navigation" }, ...]`,
typing filters the options by label, the first match is highlighted, and Enter
or a click reports `Picked`. Escape asks the dialog to close through
`RequestedClose` with reason `"escape-key"`, and the typed text stays as it is
when the caller declines the close.

## Styles

`@easter-review-desk/ui-command/command.css` holds the shared styles. The
integrator loads it after the active theme; no TypeScript file imports CSS.
Selectors are limited to the package's `.review-desk-command-*` classes and
their own data attributes. They keep the original look: the command container,
the input group and its search addon, the scrollable list without a visible
scrollbar, the empty message, groups and headings, muted highlighted options
and rounded options inside the dialog, plus the centered top-third dialog, its
overlay and its hidden header. All colours, radii and elevations come from the
active theme's variables.

## Rules

Follow the root [AGENTS.md](../../AGENTS.md) and [REVIEW.md](../../REVIEW.md).
Keep the kit's composition and event contract: do not duplicate filtering,
keyboard navigation, dialog focus or ARIA logic, and do not add built-in copy,
new dependencies or selectors of another package. The caller supplies the
translated labels, title and description. Tests use `@effect/vitest` with
`HtmlScene`, `HtmlPlay`, `HtmlLocator` and `TestHost` on the real Effect
components. They cover the static parts, filtering, the empty state, hidden
items and groups, Enter selection, ignoring the Escape keyup rewrite of the
query, keeping the dialog and query when the consumer declines a close, the
dialog close reason and an outside press. Run the focused test from this
package with `mise exec -- bun run test`.
