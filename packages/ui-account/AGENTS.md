# @easter-review-desk/ui-account

The shared account dialog of the web application and the Chrome extension.
It renders the original account trigger and dialog: the extension key list,
the key creation form, the newly created key notice, the failure alert and
the sign-out action. The dialog composes the shared button, field and input
controls with the headless `Dialog` of `effect/ui/kit`. The package carries no
translations, no authentication, no network access and no stored data.

## Public entry

`@easter-review-desk/ui-account/account` exports:

- `Account`, a component with props `labels`, `keys`, optional `created`,
  `failed` and `pending`. The caller supplies every already translated label
  and owns the key list, the created secret, whether the failure message is
  shown and whether an operation is pending.
- `AccountEvents`: `ChangedOpen` with the new open state, `RequestedKeyCreation`
  with the trimmed nonblank key name, `RequestedKeyRevocation` with the key id
  and `RequestedSignOut`. The parent loads the keys and clears `created` and
  `keys` when the dialog opens or closes, performs each requested operation,
  clears `failed` when it starts one, and passes the results back as props.
- `AccountLabels`, `AccountKey` and `AccountProps`: the schemas and types of
  the labels, one key row (`id` and optional nullable `name`) and the props.
  The labels are `open`, `title`, `revokeHint`, `keyName`, `create`, `created`,
  `copyHint`, `failed`, `revoke`, `signOut` and `close`.

The component owns the open state and the name field. A successful creation
is reported by setting `created` to a nonblank key wrapped by `Redacted.make`.
The dialog starts closed when the user returns through history. The name
field then resets, as the original form did after a successful create. A
failed creation leaves the typed name in place. Closing the dialog clears the
name field. Submitting a blank or whitespace-only name sends no event. The
create, revoke and sign-out buttons are disabled while `pending` is true; the
dialog can still be closed.

## Markup and styles

The rendered parts keep the original `data-slot` values: `dialog-trigger`,
`dialog-portal`, `dialog-overlay`, `dialog-content`, `dialog-header`,
`dialog-title`, `dialog-description`, `dialog-footer`, `dialog-close`,
`field`, `field-group`, `field-label`, `field-description`, `input` and
`button`. The name input keeps the id and name `name`; the created key input
is read-only and has a generated id named by its label. The close button draws
the Lucide X outline and contains the visually hidden `close` text as its
accessible name.

`@easter-review-desk/ui-account/account.css` holds the styles. The integrator
loads it after the active theme and after the stylesheets of the shared
button, field, input and label controls; TypeScript sources never import CSS.
Selectors are limited to this package's `.review-desk-account*` classes and
their own data attributes. They use the active theme's variables and add no
fixed colours or global selectors.

## Usage

```ts
Account(h, {
  props: {
    labels: {
      open,
      title,
      revokeHint,
      keyName,
      create,
      created,
      copyHint,
      failed,
      revoke,
      signOut,
      close
    },
    keys: model.keys,
    created: model.created,
    failed: model.failed,
    pending: model.pending
  },
  onEmit: {
    ChangedOpen: ({ open }) => Message.ChangedAccountOpen({ open }),
    RequestedKeyCreation: ({ name }) => Message.RequestedKeyCreation({ name }),
    RequestedKeyRevocation: ({ keyId }) =>
      Message.RequestedKeyRevocation({ keyId }),
    RequestedSignOut: () => Message.RequestedSignOut()
  }
})
```

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlPlay`,
`HtmlLocator`, `Locator` and `TestHost` on the real component. They cover the
trigger and dialog parts, labels and accessible names, the form and trimmed
creation, blank submission, the created key reset, key revocation, sign-out,
the failure alert, pending states, closing by the close button and outside
press, focus return and translated label updates that keep the typed name.
Run the focused test from this package with `mise exec -- bun run test`.
