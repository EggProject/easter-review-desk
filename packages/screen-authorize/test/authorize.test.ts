import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { Authorize, AuthorizeEvents } from "../src/authorize.ts"
import type { AuthorizeLabels, AuthorizeProps } from "../src/authorize.ts"

const hungarian: AuthorizeLabels = {
  title: "Hozzáférés a Review Deskhez",
  confirm: "Csak akkor engedélyezd, ha te indítottad a kapcsolódást.",
  client: "Kliens",
  redirect: "A válasz címe",
  permissions:
    "A kliens olvashatja a közös munkateret, tételeket küldhet és jelöléseket menthet.",
  offline: "A hozzáférést később újabb belépés nélkül megújíthatja.",
  failed: "A kérés érvénytelen vagy lejárt. Indítsd újra a kapcsolódást.",
  reject: "Elutasítás",
  allow: "Engedélyezés"
}

const english: AuthorizeLabels = {
  title: "Access to Review Desk",
  confirm: "Allow access only if you started this connection.",
  client: "Client",
  redirect: "Redirect address",
  permissions:
    "The client can read the shared workspace, send items and save marks.",
  offline: "It can renew access later without asking you to sign in again.",
  failed: "The request is invalid or has expired. Restart the connection.",
  reject: "Deny",
  allow: "Allow"
}

const clientId = "review-desk-extension"
const redirectUri = "https://extension.example.test/callback"

interface AuthorizeOverrides {
  readonly clientId?: string | null
  readonly redirectUri?: string | null
  readonly offlineAccess?: boolean
  readonly pending?: boolean
  readonly failed?: boolean
  readonly labels?: AuthorizeLabels
}

const props = (overrides: AuthorizeOverrides = {}): AuthorizeProps => ({
  clientId: overrides.clientId === undefined ? clientId : overrides.clientId,
  redirectUri: overrides.redirectUri === undefined
    ? redirectUri
    : overrides.redirectUri,
  offlineAccess: overrides.offlineAccess ?? false,
  pending: overrides.pending ?? false,
  failed: overrides.failed ?? false,
  labels: overrides.labels ?? hungarian
})

describe("Authorize", () => {
  it.effect("renders the consent card with the caller's request data", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Authorize, props())

      yield* play
        .expect(Locator.tag("main")).toHaveAttributes({
          class: "review-desk-consent"
        })
      yield* play
        .expect(Locator.attr("data-slot", "card-title")).toHaveText(
          hungarian.title
        )
      yield* play
        .expect(
          Locator.and(Locator.tag("dd"), Locator.text(clientId))
        ).toExist()
      yield* play
        .expect(
          Locator.and(Locator.tag("dd"), Locator.text(redirectUri))
        ).toExist()
      yield* play
        .expect(Locator.className("review-desk-consent-text")).toHaveText(
          hungarian.permissions
        )
      yield* play
        .expect(
          HtmlLocator.role("button", { name: hungarian.reject })
        ).toBeEnabled()
      yield* play
        .expect(
          HtmlLocator.role("button", { name: hungarian.allow })
        ).toBeEnabled()
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("forwards the allow and reject decisions as typed events", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Authorize, props())

      yield* play.click(HtmlLocator.role("button", { name: hungarian.allow }))
      yield* play.click(HtmlLocator.role("button", { name: hungarian.reject }))

      expect(play.root.emitted).toStrictEqual([
        AuthorizeEvents.RequestedDecision({ accept: true }),
        AuthorizeEvents.RequestedDecision({ accept: false })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("disables both decisions while pending and returns to active after a failure", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Authorize, props())
      const allow = HtmlLocator.role("button", { name: hungarian.allow })
      const reject = HtmlLocator.role("button", { name: hungarian.reject })

      yield* play.click(allow)
      expect(play.root.emitted).toStrictEqual([
        AuthorizeEvents.RequestedDecision({ accept: true })
      ])

      play.root.setProps(props({ pending: true }))
      yield* play.expect(allow).toBeDisabled()
      yield* play.expect(reject).toBeDisabled()
      expect(play.root.emitted).toHaveLength(1)

      play.root.setProps(props({ pending: false, failed: true }))
      yield* play.expect(HtmlLocator.role("alert")).toHaveText(hungarian.failed)
      yield* play.expect(allow).toBeEnabled()
      yield* play.expect(reject).toBeEnabled()

      yield* play.click(allow)
      yield* play.click(reject)
      expect(play.root.emitted).toStrictEqual([
        AuthorizeEvents.RequestedDecision({ accept: true }),
        AuthorizeEvents.RequestedDecision({ accept: true }),
        AuthorizeEvents.RequestedDecision({ accept: false })
      ])

      play.root.setProps(props({ pending: true, failed: true }))
      yield* play.expect(HtmlLocator.role("alert")).toHaveText(hungarian.failed)
      yield* play.expect(allow).toBeDisabled()
      yield* play.expect(reject).toBeDisabled()
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("disables allow when the request data is missing", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Authorize, props())
      const allow = HtmlLocator.role("button", { name: hungarian.allow })
      const reject = HtmlLocator.role("button", { name: hungarian.reject })

      play.root.setProps(props({ clientId: null }))
      yield* play.expect(allow).toBeDisabled()
      yield* play.expect(reject).toBeEnabled()

      play.root.setProps(props({ redirectUri: "" }))
      yield* play.expect(allow).toBeDisabled()
      yield* play.expect(reject).toBeEnabled()

      play.root.setProps(props({ clientId: "", redirectUri: null }))
      yield* play.expect(allow).toBeDisabled()
      yield* play.expect(reject).toBeEnabled()
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("passes translated labels and the offline notice to the consent screen", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Authorize, props())
      const nextClientId = "another-client"

      play.root.setProps(
        props({
          clientId: nextClientId,
          offlineAccess: true,
          labels: english
        })
      )

      yield* play.expect(Locator.text(english.title)).toExist()
      yield* play.expect(Locator.text(hungarian.title)).toBeAbsent()
      yield* play.expect(Locator.text(nextClientId)).toExist()
      yield* play.expect(Locator.text(clientId)).toBeAbsent()
      yield* play
        .expect(Locator.className("review-desk-consent-offline"))
        .toHaveText(english.offline)
      yield* play
        .expect(HtmlLocator.role("button", { name: english.allow }))
        .toExist()
      yield* play
        .expect(HtmlLocator.role("button", { name: english.reject }))
        .toExist()
      yield* play
        .expect(HtmlLocator.role("button", { name: hungarian.allow }))
        .toBeAbsent()
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))
})
