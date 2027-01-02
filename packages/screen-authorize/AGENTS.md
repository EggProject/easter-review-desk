# @easter-review-desk/screen-authorize

The authorization screen shared by the review clients: it shows the consent
screen for an authorization request and forwards the reviewer's decision to the
caller. It composes the public `@easter-review-desk/screen-consent/consent`
entry and adds no markup of its own. The package carries no copy, no
translation, no authentication, no network access, no Chrome dependency, no
runtime and no React. The caller supplies the request data, labels, pending and
failed state, performs the decision request and passes the result back as
props.

## Files

- `src/authorize.ts` is the public entry: the label, props and event exports,
  the `Authorize` component and its types.
- `src/authorize.css` documents that the screen adds no own elements or rules;
  the consent stylesheet carries the screen styles.
- `test/authorize.test.ts` mounts the real component with `HtmlScene` and
  `HtmlPlay` and checks the delegated markup, events, state round trip and
  translated updates.

## Public entry

`@easter-review-desk/screen-authorize/authorize` exports:

- `AuthorizeLabels` and `AuthorizeProps`, aliases of the consent label and prop
  schemas: `clientId` and `redirectUri` (string or `null`), optional
  `offlineAccess`, `pending` and `failed` flags and the localized `labels`
  (`title`, `confirm`, `client`, `redirect`, `permissions`, `offline`, `failed`,
  `reject` and `allow`).
- `AuthorizeEvents`, the consent decision event schema: a tagged enum with
  `RequestedDecision({ accept })`, where `true` is allow and `false` is deny.
- `Authorize`, a schema-backed component with no model state. Its view renders
  `Consent` from `@easter-review-desk/screen-consent/consent` with the caller's
  props and maps the child decision to `AuthorizeEvents.RequestedDecision`. The
  component performs no authentication, no request, no navigation and reads no
  browser location.

The rendered elements are the consent screen's elements and keep the same
`data-slot` values and classes. The caller answers each decision by passing
`pending`, `failed` and the translated labels back; a failed request leaves the
buttons usable for another attempt and shows the failure alert even while a new
attempt is pending.

## Styles

`@easter-review-desk/screen-authorize/authorize.css` contains only a comment:
the screen adds no elements of its own. The integrator loads the active theme,
the shared card and button stylesheets, the consent stylesheet and then this
stylesheet; TypeScript sources never import CSS. No selector, fixed color or
global rule is added by this package.

## Usage

```ts
Authorize(h, {
  props: {
    clientId,
    redirectUri,
    offlineAccess,
    pending,
    failed,
    labels: consentLabels
  },
  onEmit: {
    RequestedDecision: ({ accept }) =>
      Message.RequestedAuthorizationDecision({ accept })
  }
})
```

The parent reads the request values and scopes, stores the pending and failed
state while it posts the decision, and passes the translated consent labels
back on every render.

## Checks

Follow the [project rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `it.effect`,
`HtmlScene`, `HtmlPlay`, `HtmlLocator`, `Locator` and `TestHost` on the real
component. They cover the delegated consent markup and request data, the allow
and reject events, the pending lock, the failure alert and active retry,
missing request data, the offline notice and translated label updates. Run the
focused test from this package with `mise exec -- bun run test`.
