import { it } from "@effect/vitest"
import { Effect, Layer } from "effect"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { CheckConnection } from "../src/browser/extension-connection.ts"
import { ConnectionExample } from "../src/browser/extension-options.ts"
import { connectionLabels } from "../src/browser/extension-screens-labels.ts"

for (const language of ["hu", "en"] as const) {
  it.effect("saves a Desk address, signs in and disconnects without a key in " + language, () =>
    Effect.gen(function* () {
      const props = yield* Effect.promise(() => connectionLabels(language))
      const { labels, invalid, required } = props
      const account = "Ada Example"
      const play = yield* HtmlPlay.make(ConnectionExample, {
        ...props, account, protocols: ["https:", "http:"],
        images: { logo: "logo.svg", inverseLogo: "inverse.svg", mark: "mark.svg" },
      })
      const address = HtmlLocator.role("textbox", { name: labels.address })
      const save = HtmlLocator.role("button", { name: labels.save })
      const connect = HtmlLocator.role("button", { name: labels.signIn })
      const disconnect = HtmlLocator.role("button", { name: labels.signOut })
      const error = Locator.attr("id", "desk-address-error")
      yield* play.expect(Locator.attr("type", "password")).toBeAbsent()
      yield* play.click(save)
      yield* play.expect(error).toHaveText(required)
      yield* play.expect(address).toBeFocused()
      yield* play.type(address, "ftp://desk.example.com")
      yield* play.click(connect)
      yield* play.expect(error).toHaveText(invalid)
      yield* play.expect(disconnect).toBeAbsent()
      yield* play.type(address, "https://desk.example.com")
      yield* play.click(save)
      yield* play.expect(error).toBeAbsent()
      yield* play.expect(Locator.tag("output")).toHaveText(labels.saved)
      yield* play.click(connect)
      yield* play.expect(Locator.text(account)).toExist()
      yield* play.expect(connect).toBeAbsent()
      yield* play.click(disconnect)
      yield* play.expect(Locator.text(account)).toBeAbsent()
      yield* play.expect(connect).toBeEnabled()
      yield* play.expect(address).toHaveValue("https://desk.example.com")
    }).pipe(Effect.scoped, Effect.provide(Layer.merge(TestHost.layer(), CheckConnection.local))))
}
