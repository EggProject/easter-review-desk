import {
  Options, OptionsConnection, OptionsErrors, OptionsImages, OptionsLabels,
} from "@easter-review-desk/extension-options/options"
import { Schema } from "effect"
import { Html } from "effect/ui/html"
import { CheckConnection, ConnectionMessage } from "./extension-connection.ts"

export const ConnectionExample = Html.component({
  name: "ConnectionExample",
  props: Schema.Struct({
    labels: OptionsLabels,
    images: OptionsImages,
    protocols: Schema.Array(Schema.String),
    required: Schema.String,
    invalid: Schema.String,
    account: Schema.String,
  }),
  model: Schema.Struct({
    address: Schema.String,
    saving: Schema.Boolean,
    savedAddress: Schema.NullOr(Schema.String),
    errors: OptionsErrors,
    connection: OptionsConnection,
  }),
  message: ConnectionMessage,
}).make({
  init: () => ({ address: "", savedAddress: null, saving: false, errors: {}, connection: OptionsConnection.Disconnected() }),
  update: {
    Requested: ($, { event }) => {
      switch (event._tag) {
        case "RequestedAddressChange":
          return $.evolve({ address: event.address, savedAddress: null, errors: {}, connection: OptionsConnection.Disconnected() })
        case "RequestedSignOut":
          return $.evolve({ connection: OptionsConnection.Disconnected() })
        case "RequestedSignIn":
        case "RequestedSave": {
          const signIn = event._tag === "RequestedSignIn"
          return $.evolve({
            saving: !signIn,
            savedAddress: signIn ? $.model.savedAddress : null,
            connection: signIn ? OptionsConnection.SigningIn() : $.model.connection,
          }).run(CheckConnection.make({ address: event.address, signIn, protocols: $.props.protocols }))
        }
      }
    },
    Completed: ($, { address, signIn, valid }) => {
      if ($.model.address !== address) return $.model
      const error = address.trim() ? $.props.invalid : $.props.required
      return $.evolve({
        saving: false,
        savedAddress: signIn ? $.model.savedAddress : valid ? address : null,
        errors: valid ? {} : {
          address: { message: error, attempt: ($.model.errors.address?.attempt ?? 0) + 1 },
        },
        connection: !signIn ? $.model.connection : valid
          ? OptionsConnection.Connected({ account: $.props.account })
          : OptionsConnection.Disconnected(),
      })
    },
  },
  view: (h, model) => Options(h, {
    props: { labels: h.props.labels, images: h.props.images, ...model },
    onEmit: event => ConnectionMessage.Requested({ event }),
  }),
})
