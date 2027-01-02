import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { HtmlLocator, HtmlPlay, HtmlScene } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { Consent, ConsentEvents } from "../src/consent.ts"
import type { ConsentLabels, ConsentProps } from "../src/consent.ts"

const hungarian: ConsentLabels = {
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

const english: ConsentLabels = {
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

interface ConsentOverrides {
  readonly clientId?: string | null
  readonly redirectUri?: string | null
  readonly offlineAccess?: boolean
  readonly pending?: boolean
  readonly failed?: boolean
  readonly labels?: ConsentLabels
}

const props = (overrides: ConsentOverrides = {}): ConsentProps => ({
  clientId: overrides.clientId === undefined ? clientId : overrides.clientId,
  redirectUri: overrides.redirectUri === undefined
    ? redirectUri
    : overrides.redirectUri,
  offlineAccess: overrides.offlineAccess ?? false,
  pending: overrides.pending ?? false,
  failed: overrides.failed ?? false,
  labels: overrides.labels ?? hungarian
})

describe("Consent", () => {
  it.effect("renders the consent card, displayed request data and decisions", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(Consent, props())
      const reject = HtmlLocator.role("button", { name: hungarian.reject })
      const allow = HtmlLocator.role("button", { name: hungarian.allow })

      scene
        .expect(Locator.tag("main")).toHaveAttributes({
          class: "review-desk-consent"
        })
        .expect(Locator.attr("data-slot", "card")).toHaveAttributes({
          class: "review-desk-card review-desk-consent-card",
          "data-size": "default"
        })
        .expect(Locator.attr("data-slot", "card-title")).toHaveText(
          hungarian.title
        )
        .expect(Locator.attr("data-slot", "card-description")).toHaveText(
          hungarian.confirm
        )
        .expect(Locator.className("review-desk-consent-content"))
        .toHaveAttribute("class", "review-desk-card-content review-desk-consent-content")
        .expect(Locator.tag("dl")).toHaveAttribute(
          "class",
          "review-desk-consent-details"
        )
        .expect(Locator.and(Locator.tag("dt"), Locator.text(hungarian.client)))
        .toHaveAttribute("class", "review-desk-consent-term")
        .expect(Locator.and(Locator.tag("dd"), Locator.text(clientId)))
        .toHaveAttribute("class", "review-desk-consent-value")
        .expect(Locator.and(Locator.tag("dt"), Locator.text(hungarian.redirect)))
        .toExist()
        .expect(Locator.and(Locator.tag("dd"), Locator.text(redirectUri)))
        .toExist()
        .expect(Locator.tag("dt")).toHaveCount(2)
        .expect(Locator.tag("dd")).toHaveCount(2)
        .expect(Locator.className("review-desk-consent-text")).toHaveText(
          hungarian.permissions
        )
        .expect(Locator.className("review-desk-consent-offline")).toBeAbsent()
        .expect(HtmlLocator.role("alert")).toHaveCount(0)
        .expect(Locator.attr("data-slot", "card-footer")).toHaveAttribute(
          "class",
          "review-desk-card-footer review-desk-consent-footer"
        )
        .expect(reject).toHaveAttributes({
          type: "button",
          "data-slot": "button",
          "data-variant": "outline",
          class: "review-desk-button"
        })
        .expect(reject).toHaveAccessibleName(hungarian.reject)
        .expect(reject).toBeEnabled()
        .expect(allow).toHaveAttributes({
          type: "button",
          "data-slot": "button",
          "data-variant": "default",
          class: "review-desk-button"
        })
        .expect(allow).toHaveAccessibleName(hungarian.allow)
        .expect(allow).toBeEnabled()
    }))

  it.effect("shows the offline notice and the failure alert when requested", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(
        Consent,
        props({ offlineAccess: true, failed: true })
      )

      scene
        .expect(Locator.className("review-desk-consent-offline"))
        .toHaveText(hungarian.offline)
        .expect(Locator.className("review-desk-consent-failed"))
        .toHaveText(hungarian.failed)
        .expect(HtmlLocator.role("alert")).toHaveAttribute(
          "class",
          "review-desk-consent-failed"
        )
    }))

  it.effect("disables allow while pending or without both request values", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Consent, props())
      const reject = HtmlLocator.role("button", { name: hungarian.reject })
      const allow = HtmlLocator.role("button", { name: hungarian.allow })

      yield* play.expect(allow).toBeEnabled()
      yield* play.expect(reject).toBeEnabled()

      play.root.setProps(props({ pending: true }))
      yield* play.expect(allow).toBeDisabled()
      yield* play.expect(reject).toBeDisabled()

      play.root.setProps(props({ clientId: null }))
      yield* play.expect(allow).toBeDisabled()
      yield* play.expect(reject).toBeEnabled()

      play.root.setProps(props({ clientId: "" }))
      yield* play.expect(allow).toBeDisabled()
      yield* play.expect(reject).toBeEnabled()

      play.root.setProps(props({ redirectUri: null }))
      yield* play.expect(allow).toBeDisabled()
      yield* play.expect(reject).toBeEnabled()

      play.root.setProps(props({ redirectUri: "" }))
      yield* play.expect(allow).toBeDisabled()
      yield* play.expect(reject).toBeEnabled()

      play.root.setProps(props())
      yield* play.expect(allow).toBeEnabled()
      yield* play.expect(reject).toBeEnabled()
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("reports the allow and reject decisions separately", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Consent, props())

      yield* play.click(
        HtmlLocator.role("button", { name: hungarian.reject })
      )
      yield* play.click(HtmlLocator.role("button", { name: hungarian.allow }))

      expect(play.root.emitted).toStrictEqual([
        ConsentEvents.RequestedDecision({ accept: false }),
        ConsentEvents.RequestedDecision({ accept: true })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("updates the labels, request values and flags from new props", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Consent, props())
      const nextClientId = "another-client"
      const nextRedirectUri = "https://another.example.test/return"

      play.root.setProps(
        props({
          clientId: nextClientId,
          redirectUri: nextRedirectUri,
          offlineAccess: true,
          failed: true,
          labels: english
        })
      )

      yield* play.expect(Locator.text(english.title)).toExist()
      yield* play.expect(Locator.text(hungarian.title)).toBeAbsent()
      yield* play.expect(Locator.text(nextClientId)).toExist()
      yield* play.expect(Locator.text(clientId)).toBeAbsent()
      yield* play
        .expect(Locator.text(english.offline))
        .toHaveAttribute("class", "review-desk-consent-offline")
      yield* play.expect(HtmlLocator.role("alert")).toHaveText(english.failed)
      yield* play
        .expect(HtmlLocator.role("button", { name: english.reject }))
        .toExist()
      yield* play
        .expect(HtmlLocator.role("button", { name: english.allow }))
        .toExist()
      yield* play
        .expect(HtmlLocator.role("button", { name: hungarian.allow }))
        .toBeAbsent()
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("keeps the typed decision event", () =>
    Effect.sync(() => {
      const event = ConsentEvents.RequestedDecision({ accept: true })
      expect(event._tag).toBe("RequestedDecision")
      expect(event.accept).toBe(true)
    }))
})
