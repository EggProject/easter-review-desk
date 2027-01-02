# @easter-review-desk/ui-toast

The shared short notifications of the web application and the Chrome
extension. It keeps the original notification types, icons, data slots and
styles, and leaves the list and its timing to the caller. There is no global
queue and no timer in the package.

## Public entry

`@easter-review-desk/ui-toast/toast` exports:

- `Toast`, a headless `Html.component` that draws one notification. Its props
  are the optional `type` (`"error"`, `"success"`, `"warning"` or `"info"`,
  `"info"` by default), the already translated `typeLabel` announced to
  screen readers as the notification's accessible name, `title`, optional
  `description`, optional `actionLabel` and the translated `closeLabel` of the
  close button. It renders `data-slot` values `toast`, `toast-content`,
  `toast-icon`, `toast-title`, `toast-description`, `toast-action` and
  `toast-close`, with `data-type` set to the resolved type and `role="group"`
  labelled by `typeLabel`.
- `ToastEvents` reports `Dismissed` on a close button press or Escape within
  the focused toast. Input and text composition retain Escape. It reports
  `ActionPressed` when the optional action button is pressed. The caller
  decides whether to remove the notification from its own state; the action
  does not dismiss it.
- `Toaster` takes the region label and optional `notificationsKeyCode` in
  `props`. The caller supplies the visible notifications in `children`.
  Only a nonempty list accepts the configured key. The region has
  `role="region"`, `tabindex="-1"` and a polite live region. Pressing Escape
  in the list calls `onDismiss`. Pressing it on a notification dismisses
  just that notification. When the list empties while focused, the
  previous control gets focus back.
- `ToastProps`, `ToastEvents` and `ToastType` schema and type exports.

`@easter-review-desk/ui-toast/toast.css` holds the styles. The integrator
loads it after the active theme and the shared button styles; TypeScript
sources never import CSS. Selectors are limited to this package's
`.review-desk-toast*` classes and use the active theme's variables. The region
sits at the bottom right and becomes a full-width inset column on narrow
viewports. Each type uses the original panel colors, border and status icon;
information notifications keep the neutral popover look.

## Usage

```ts
h.div(
  h.button.on("click", Message.RequestedShow()).children(labels.show),
  Toaster(h, {
    props: { label: labels.notifications, notificationsKeyCode: config.keys.notifications },
    onDismiss: Message.DismissedToast(),
    children: [model.toast === undefined
      ? undefined
      : Toast(h, {
        props: {
          type: model.toast.type,
          typeLabel: labels.types[model.toast.type],
          title: model.toast.title,
          description: model.toast.description,
          actionLabel: model.toast.actionLabel,
          closeLabel: labels.closeToast
        },
        onEmit: {
          Dismissed: () => Message.DismissedToast(),
          ActionPressed: () => Message.PressedToastAction()
        }
      })]
  })
)
```

The caller holds the visible notifications, updates or removes them on the
events, and runs any timeout with a command or subscription. The timeout and
the application state stay outside this package.

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlPlay`,
`HtmlLocator` and `TestHost` on the real component and a parent harness. They
cover the four types and their announced labels, the region's live region
attributes, optional description and action content, showing and removing a
notification through its close button and reporting the action without
dismissing it. Run the focused test from this package with
`mise exec -- bun run test`.
