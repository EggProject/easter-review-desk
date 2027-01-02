# @easter-review-desk/screen-consent

The consent screen shared by the review clients: it asks the reviewer to allow
or deny the permissions of a displayed request. It replaces the consent view of
the web application over the shared `@easter-review-desk/ui-card` and
`@easter-review-desk/ui-button` packages. The package carries no copy of its
own, no translation, no network access, no Chrome dependency, no runtime and no
React. The caller supplies the displayed request data and every localized text
and owns the decision request.

## Files

- `src/consent.ts` is the public entry: the label, props and event schemas, the
  `Consent` component and its types.
- `src/consent.css` holds the scoped styles.
- `test/consent.test.ts` mounts the real component with `HtmlScene` and
  `HtmlPlay` and checks its markup, states, events and translated updates.

## Public entry

`@easter-review-desk/screen-consent/consent` exports:

- `ConsentLabels`: the localized texts `title`, `confirm`, `client`, `redirect`,
  `permissions`, `offline`, `failed`, `reject` and `allow`.
- `ConsentProps`: `clientId` and `redirectUri`, each a string or `null` when the
  request did not name them; optional `offlineAccess` (default false) for the
  offline scope notice; optional `pending` (default false) to disable both
  decisions; optional `failed` (default false) for the failure alert; and
  `labels`.
- `ConsentEvents`, a tagged enum with `RequestedDecision({ accept })` carrying
  `true` for allow and `false` for deny.
- `Consent`, a schema-backed component with no model state. The shared card
  shows the title, the confirmation text, the client and redirect address in a
  description list, the permission summary, the offline notice when
  `offlineAccess` is true and the `role="alert"` failure text when `failed` is
  true. Allow stays disabled while `pending` is true or while `clientId` or
  `redirectUri` is `null` or empty; deny stays disabled only while `pending` is
  true. A press emits only its own `RequestedDecision`; a disabled button sends
  nothing.

The caller reads the request values and derives `offlineAccess` from the
requested scopes, stores `pending` and `failed`, handles the requested decision
and passes the translated labels back on every render. The component performs
no request and reads no browser location.

The rendered parts keep the original `data-slot` values: `card`, `card-header`,
`card-title`, `card-description`, `card-content`, `card-footer` and `button`.
The buttons keep the outline deny and default allow variants. The package adds
the classes `review-desk-consent`, `review-desk-consent-card`,
`review-desk-consent-content`, `review-desk-consent-details`,
`review-desk-consent-term`, `review-desk-consent-value`,
`review-desk-consent-text`, `review-desk-consent-offline`,
`review-desk-consent-failed` and `review-desk-consent-footer`.

## Styles

`@easter-review-desk/screen-consent/consent.css` holds the scoped styles. The
integrator loads the active theme, the shared card and button stylesheets and
then this stylesheet; TypeScript sources never import CSS. Selectors stay
within this package's `.review-desk-consent-*` classes. The rules reproduce the
full-height centered layout with 1rem padding, the 28rem card width, the 1rem
content grid gap, the 0.25rem description list gap, address wrapping, the reset
paragraph margins and the end-aligned 0.5rem footer gap. No literal color and
no global selector is added.

## Usage

```ts
Consent(h, {
  props: {
    clientId,
    redirectUri,
    offlineAccess,
    pending,
    failed,
    labels: {
      title: translate("consent.title"),
      confirm: translate("consent.confirm"),
      client: translate("consent.client"),
      redirect: translate("consent.redirect"),
      permissions: translate("consent.permissions"),
      offline: translate("consent.offline"),
      failed: translate("consent.failed"),
      reject: translate("consent.reject"),
      allow: translate("consent.allow")
    }
  },
  onEmit: {
    RequestedDecision: ({ accept }) =>
      Message.RequestedConsentDecision({ accept })
  }
})
```

## Checks

Follow the [project rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `it.effect`,
`HtmlScene`, `HtmlPlay`, `HtmlLocator`, `Locator` and `TestHost` on the real
component. They cover the card and description list parts, the visible values,
optional offline notice and failure alert, the disabled allow and deny states
for pending and missing request values, the separate decisions, translated
updates and the typed event. Run the focused test from this package with
`mise exec -- bun run test`.
