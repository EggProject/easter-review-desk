# @easter-review-desk/ui-enable-notifications

The shared enable-notifications control of the Review Desk sidebar. The
package renders the original outline button or nothing when the browser
cannot ask for notifications, and it reports the request to the parent. It
holds no translation, no browser state and no notification permission logic:
the caller checks the actual browser capability and asks for permission.

## Public entry

`@easter-review-desk/ui-enable-notifications/enable-notifications` exports:

- `EnableNotificationsProps`: `{ visible, label }`. `visible` is the caller's
  answer to whether permission can be asked (the original secure-context and
  `default` permission check); `label` is the translated button text.
- `EnableNotificationsEvents`: `RequestedPermission`, emitted when the button
  is pressed.
- `EnableNotifications`, an `Html.component` built on the shared
  `@easter-review-desk/ui-button` Button. While `visible` is true it renders an
  outline button with class `review-desk-enable-notifications` and the caller's
  label. While `visible` is false it renders an empty hidden decorative span
  and no button, matching the original hidden state. Pressing the button emits
  only `RequestedPermission`; the component never calls a browser permission
  API, reads browser globals or changes its own visibility.

## Styles

`@easter-review-desk/ui-enable-notifications/enable-notifications.css` holds
the package style. The integrator loads the active theme, the shared button
stylesheet and this stylesheet after them; no TypeScript file imports CSS.
The rule stretches the button to the sidebar footer width as the original
outline button did inside the vertical footer. It selects only this package's
`.review-desk-enable-notifications` class and uses no fixed colour or global
selector.

## Usage

```ts
EnableNotifications(h, {
  props: {
    visible: canAskNotifications(),
    label: translate("navigation.notifications.enable")
  },
  onEmit: {
    RequestedPermission: () => Message.RequestedNotificationPermission()
  }
})
```

The parent handles the event by performing the browser permission request and
passing the resulting visibility back as `visible`.

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `it.effect`,
`HtmlScene`, `HtmlPlay`, `HtmlLocator`, `Locator` and `TestHost` on the real
component. They cover the outline button, accessible name and hidden state,
the emitted permission request and label and visibility updates. Run the
focused test from this package with `mise exec -- bun run test`.
