# @easter-review-desk/screen-session-error

The session error screen shared by the review clients: it shows that a session
could not start and offers a retry. It replaces the session error view of the
web application over the shared `@easter-review-desk/ui-error-state`,
`@easter-review-desk/ui-card` and `@easter-review-desk/ui-button` packages. The
package carries no copy, no translation, no browser location, no reload, no
Chrome dependency, no runtime and no React. The caller supplies every localized
text and handles the retry.

## Files

- `src/session-error.ts` is the public entry: the label, props and event
  schemas, the `SessionError` component and its types.
- `src/session-error.css` holds the scoped styles.
- `test/session-error.test.ts` mounts the real component with `HtmlScene` and
  `HtmlPlay` and checks its markup, icon, event and translated updates.

## Public entry

`@easter-review-desk/screen-session-error/session-error` exports:

- `SessionErrorLabels`: the localized `title`, `description` and `retry` texts.
- `SessionErrorProps`: `labels`.
- `SessionErrorEvents`, a tagged enum with the empty `RequestedRetry` event.
- `SessionError`, a schema-backed component with no model state. It renders a
  `main` holding the shared `ErrorState`: the title is a `role="alert"` card
  title, the description is ordinary card text, and the action is the shared
  default button with `type="button"`. The button carries the Lucide
  `refresh-cw` outline icon with the `data-icon="inline-start"` marker and
  `aria-hidden="true"`, followed by the retry label. Every retry press emits
  `RequestedRetry`; the component performs no reload itself.

The rendered parts keep the original `data-slot` values: `card`, `card-header`,
`card-title`, `card-description`, `card-content` and `button`. The screen adds
the classes `review-desk-session-error` on the root and
`review-desk-session-error-icon` on the icon.

The parent reloads the page or retries the session on `RequestedRetry` and
passes the translated labels again on every render.

## Styles

`@easter-review-desk/screen-session-error/session-error.css` holds the scoped
styles. The integrator loads the active theme, the shared card, button and
error-state stylesheets and then this stylesheet; TypeScript sources never
import CSS. Selectors are limited to this package's two classes. The root is a
full viewport height centered grid and the icon is 1rem square, does not
shrink and ignores pointer events. No literal color and no global selector is
added.

## Usage

```ts
SessionError(h, {
  props: {
    labels: {
      title: translate("session.title"),
      description: translate("session.description"),
      retry: translate("session.retry")
    }
  },
  onEmit: {
    RequestedRetry: () => Message.RetrySession()
  }
})
```

## Checks

Follow the [project rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `it.effect`,
`HtmlScene`, `HtmlPlay`, `HtmlLocator`, `Locator` and `TestHost` on the real
component. They cover the alert title, description, shared error state, retry
button, Lucide icon geometry and attributes, the retry events and translated
label updates. Run the focused test from this package with
`mise exec -- bun run test`.
