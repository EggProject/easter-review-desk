import { PanelEvents } from "@easter-review-desk/extension-panel/panel"
import { Context, Effect, Layer, Schema } from "effect"
import { Command, UiSchema } from "effect/ui"

export class SettingsPageError extends Schema.TaggedError<SettingsPageError>()(
  "fixtures/SettingsPageError",
  { cause: Schema.Defect() }
) {}

export class SettingsPage extends Context.Service<SettingsPage, {
  readonly openOptionsPage: () => Effect.Effect<void, SettingsPageError>
}>()("fixtures/SettingsPage") {}

export const settingsPageLayer = (
  openOptionsPage: () => Promise<void>
): Layer.Layer<SettingsPage> =>
  Layer.succeed(SettingsPage, {
    openOptionsPage: () => Effect.tryPromise({
      try: () => openOptionsPage(),
      catch: cause => new SettingsPageError({ cause }),
    }),
  })

export const SettingsMessage = UiSchema.TaggedEnum({
  Requested: { event: PanelEvents },
  SucceededOpenSettingsPage: {},
  FailedOpenSettingsPage: {},
})

export class OpenSettingsPage extends Command.Service<OpenSettingsPage>()(
  "fixtures/OpenSettingsPage",
  { success: SettingsMessage }
) {
  static readonly layer = this.toLayer(Effect.gen(function*() {
    const settingsPage = yield* SettingsPage
    return () => settingsPage.openOptionsPage().pipe(
      Effect.match({
        onSuccess: () => SettingsMessage.SucceededOpenSettingsPage(),
        onFailure: () => SettingsMessage.FailedOpenSettingsPage(),
      })
    )
  }))
}
