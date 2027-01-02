# @easter-review-desk/ui-sidebar

The shared application sidebar of the web application and the Chrome
extension. It keeps the original sidebar frame, desktop gap and container,
mobile sheet, trigger, rail, navigation groups and menu parts, with the
original `data-slot`, `data-sidebar`, `data-state`, `data-side`, `data-size` and
`data-active` attributes and the active theme's `--sidebar-*` variables.

## Public entries

`@easter-review-desk/ui-sidebar/sidebar` exports:

- `SidebarProvider`, a headless provider of the sidebar state. It takes props
  `isMobile`, `defaultOpen` (true by default) and `open` (optional controlled
  value), puts its shared value in `SidebarContext` (`state`, `open`,
  `openMobile`, `isMobile`) and reports `SidebarProviderEvents`: `ChangedOpen`
  and `ChangedMobileOpen`. It toggles the desktop sidebar with Ctrl+B or
  Meta+B on the document, prevents that shortcut's default, and toggles the
  mobile drawer separately while `isMobile` is true. It has no storage,
  `matchMedia` or `window` access; the client supplies `isMobile` and can
  persist the emitted values. Its `view` closure receives the decorated
  `wrapper` part (`data-slot="sidebar-wrapper"`, the default sidebar width
  variables) and the current `state`, `open`, `openMobile` and `isMobile`
  values. Mount it inside a component view:
  `SidebarProvider(h, { props, onEmit, view: (sidebar) => sidebar.wrapper(h.div).children(...) })`.
- `SidebarProviderMessage`: the provider messages `ToggledSidebar`,
  `ChangedSidebarOpen` and `ChangedMobileSidebarOpen`. A reader component can
  send them with `$.send(SidebarProvider, message)` from its update.
- `useSidebar(h)`: a reader helper for a component whose definition declares
  `reads: { sidebar: SidebarProvider }`; it returns the shared
  `SidebarContext`.
- `Sidebar`, a component with a `content` slot that reads the provider. Its
  props are `side` (`left` or `right`, `left` by default), `variant`
  (`sidebar`, `floating` or `inset`, `sidebar` by default), `collapsible`
  (`offcanvas`, `icon` or `none`, `offcanvas` by default), `mobileTitle` and
  `mobileDescription` (the caller's translated mobile dialog heading and
  description). With `collapsible="none"` it renders one plain
  `data-slot="sidebar"` div. On mobile it renders the shared `Sheet` from
  `@easter-review-desk/ui-sheet` with `data-sidebar="sidebar"`,
  `data-slot="sidebar"`, `data-mobile="true"` and the supplied heading and
  description in a visually hidden header. On desktop it renders the outer
  `data-slot="sidebar"` root with `data-state`, `data-collapsible`,
  `data-variant` and `data-side`, the `sidebar-gap`, `sidebar-container` and
  `sidebar-inner` parts.
- `SidebarInset`, `SidebarHeader`, `SidebarFooter`, `SidebarContent`,
  `SidebarGroup`, `SidebarGroupLabel` and `SidebarGroupContent`: stateless
  `h`-first builders that return the themed element for the caller to chain
  and fill.
- `SidebarTrigger` and `SidebarRail`: interactive elements that send
  `ToggledSidebar` to the provider. `SidebarTrigger` wraps the shared
  `@easter-review-desk/ui-button` Button, draws the panel icon and a visually
  hidden `label` (`ariaLabel` optionally sets `aria-label`). `SidebarRail` is
  the native rail button with `tabindex="-1"`, the supplied `label` as
  `aria-label` and `title`, and its `data-slot="sidebar-rail"` attribute.

`@easter-review-desk/ui-sidebar/sidebar-menu` exports:

- `SidebarMenuButton`, a component with a `content` slot, an `isActive`,
  `variant` (`default` or `outline`), `size` (`default`, `sm` or `lg`),
  `tooltip` and `disabled` props. It reads the provider, marks the active
  item with `data-active`, emits the typed `SidebarMenuButtonEvents.Pressed`
  event on activation, and wraps itself in the shared
  `@easter-review-desk/ui-tooltip` Tooltip on the right side when `tooltip`
  is given. The tooltip is disabled while the sidebar is expanded or the
  viewport is mobile.
- `SidebarMenu`, `SidebarMenuItem` and `SidebarMenuBadge`: stateless `h`-first
  builders for the menu list, item and badge.
- `SidebarMenuButtonEvents`, `SidebarMenuButtonProps`,
  `SidebarMenuButtonSize` and `SidebarMenuButtonVariant`.

## Styles

`@easter-review-desk/ui-sidebar/sidebar.css` holds the shared styles. The
integrator loads it after the active theme and after the styles of the shared
controls it composes; TypeScript sources never import CSS. Selectors are
limited to this package's `.review-desk-sidebar*` classes and their own data
attributes, use the active theme's variables (including `--sidebar`,
`--sidebar-foreground`, `--sidebar-accent`, `--sidebar-accent-foreground`,
`--sidebar-border`, `--sidebar-ring`, `--corner-*` and `--elevation-*`) and
contain no fixed colours or global selectors.

## Usage

```ts
const Shell = Html.component({
  name: "Shell",
  props: Schema.Struct({ isMobile: Schema.Boolean }),
  model: Schema.Struct({ open: Schema.Boolean }),
  message: ShellMessage,
  events: ShellEvents
}).make({
  init: () => ({ open: true }),
  update: {
    ChangedProviderOpen: ($, { open }) =>
      $.evolve({ open }).emit(ShellEvents.OpenChanged({ open }))
  },
  view: (h, model) =>
    SidebarProvider(h, {
      props: { isMobile: h.props.isMobile, open: model.open },
      onEmit: {
        ChangedOpen: ({ open }) => ShellMessage.ChangedProviderOpen({ open }),
        ChangedMobileOpen: ({ open }) =>
          ShellMessage.ChangedProviderMobileOpen({ open })
      },
      view: (sidebar) =>
        sidebar.wrapper(h.div).children(
          Sidebar(h, {
            props: {
              collapsible: "icon",
              mobileTitle: labels.sidebar,
              mobileDescription: labels.mobileSidebar
            },
            slots: {
              content: [
                SidebarHeader(h).children(
                  SidebarTrigger(h, { props: { label: labels.toggleSidebar } })
                ),
                SidebarContent(h).children(
                  SidebarGroup(h).children(
                    SidebarGroupLabel(h).children(labels.work),
                    SidebarGroupContent(h).children(
                      SidebarMenu(h).children(
                        SidebarMenuItem(h).children(
                          SidebarMenuButton(h, {
                            props: { isActive: true, tooltip: labels.inbox },
                            onEmit: {
                              Pressed: () => ShellMessage.PressedInbox()
                            },
                            slots: { content: h.span(labels.inbox) }
                          }),
                          SidebarMenuBadge(h).children("2")
                        )
                      )
                    )
                  )
                ),
                SidebarRail(h, { props: { label: labels.toggleSidebar } })
              ]
            }
          }),
          SidebarInset(h).children(mainContent)
        )
    })
})
```

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlScene`,
`HtmlPlay`, `HtmlLocator`, `Locator` and `TestHost` on the real components.
Run the focused test from this package with
`mise exec -- bun run test`.
