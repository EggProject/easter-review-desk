import { describe, expect, it } from "@effect/vitest"
import { Effect, Layer, Redacted, Schema } from "effect"
import { Route, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import {
  Account,
  AccountEvents,
  AccountProps
} from "../src/account.ts"
import type { AccountLabels } from "../src/account.ts"

const english: AccountLabels = {
  open: "Account",
  title: "Extension keys",
  revokeHint: "Once you revoke a key, you can no longer use it to submit pages.",
  keyName: "Key name",
  create: "Create key",
  created: "New API key",
  copyHint: "Copy this key to the extension settings. You can only see it once.",
  failed: "The action failed. Try again.",
  revoke: "Revoke",
  signOut: "Sign out",
  close: "Close"
}

const hungarian: AccountLabels = {
  open: "Fiók",
  title: "A bővítmény kulcsai",
  revokeHint: "A visszavont kulccsal többé nem küldhetsz be oldalt.",
  keyName: "Kulcs neve",
  create: "Kulcs létrehozása",
  created: "Új API-kulcs",
  copyHint: "Másold a bővítmény beállításaiba. Csak most láthatod.",
  failed: "A művelet nem sikerült. Próbáld újra.",
  revoke: "Visszavonás",
  signOut: "Kijelentkezés",
  close: "Bezárás"
}

const baseProps: AccountProps = {
  labels: english,
  keys: []
}

const propsWith = (overrides: Partial<AccountProps>): AccountProps => ({
  ...baseProps,
  ...overrides
})

const RestoreRoute = Route.union({
  Account: Route.make("/account"),
  Other: Route.make("/other")
})

const RestoreMessage = UiSchema.TaggedEnum({
  ChangedRoute: { route: RestoreRoute },
  Ignored: {}
})

const RestoreAccountHarness = Html.component({
  name: "AccountRestoreHarness",
  props: Schema.Struct({ route: RestoreRoute }),
  model: Schema.Struct({ route: RestoreRoute }),
  message: RestoreMessage
}).make({
  init: ($) => ({ route: $.props.route }),
  update: ($, message) =>
    message._tag === "ChangedRoute"
      ? $.evolve({ route: message.route })
      : $.model,
  subscriptions: ({ model }) => [
    Router.subscription(RestoreRoute, model.route, (route) =>
      RestoreMessage.ChangedRoute({ route })
    )
  ],
  view: (h, model) =>
    model.route._tag === "Account"
      ? Account(h, {
          props: {
            labels: english,
            keys: [],
            created: Redacted.make("sk_test_history_secret")
          },
          onEmit: {
            ChangedOpen: () => RestoreMessage.Ignored(),
            RequestedKeyCreation: () => RestoreMessage.Ignored(),
            RequestedKeyRevocation: () => RestoreMessage.Ignored(),
            RequestedSignOut: () => RestoreMessage.Ignored()
          }
        })
      : h.p("Other page")
})

describe("Account", () => {
  it.effect("opens the account dialog with the original parts and closes from its controls", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Account, baseProps)
      const trigger = HtmlLocator.role("button", { name: english.open })
      const dialog = HtmlLocator.role("dialog", { name: english.title })
      const close = HtmlLocator.role("button", { name: english.close })
      const create = HtmlLocator.role("button", { name: english.create })
      const heading = HtmlLocator.role("heading", {
        name: english.title,
        level: 2
      })

      yield* play.expect(dialog).toBeAbsent()
      yield* play.expect(trigger).toHaveAttribute("type", "button")
      yield* play.expect(trigger).toHaveAttribute("data-variant", "outline")
      yield* play.expect(trigger).toHaveAttribute("data-slot", "dialog-trigger")
      yield* play.expect(trigger).toHaveAttribute("aria-haspopup", "dialog")
      yield* play.expect(trigger).toHaveAttribute("aria-expanded", "false")

      yield* play.click(trigger)

      yield* play.expect(dialog).toExist()
      yield* play.expect(dialog).toHaveAttribute("data-slot", "dialog-content")
      yield* play.expect(
        Locator.inside(
          Locator.className("review-desk-account-viewport"),
          dialog
        )
      ).toExist()
      yield* play.expect(trigger).toHaveAttribute("aria-expanded", "true")
      yield* play.expect(Locator.attr("data-slot", "dialog-portal")).toExist()
      yield* play.expect(Locator.attr("data-slot", "dialog-overlay")).toExist()
      yield* play.expect(heading).toExist()
      yield* play.expect(Locator.attr("data-slot", "dialog-header"))
        .toHaveText(english.title + english.revokeHint)
      yield* play.expect(Locator.attr("data-slot", "dialog-title"))
        .toHaveText(english.title)
      yield* play.expect(Locator.attr("data-slot", "dialog-description"))
        .toHaveText(english.revokeHint)
      yield* play.expect(Locator.attr("data-slot", "dialog-footer")).toExist()
      yield* play.expect(Locator.tag("form")).toExist()
      yield* play.expect(Locator.attr("data-slot", "field-group")).toExist()
      yield* play.expect(Locator.attr("data-slot", "field")).toExist()
      yield* play.expect(Locator.attr("data-slot", "field-label"))
        .toHaveText(english.keyName)
      yield* play.expect(create).toHaveAttribute("type", "submit")
      yield* play.expect(create).toHaveAttribute("data-variant", "default")
      yield* play.expect(create).toHaveAttribute("data-slot", "button")

      const { attrs } = play.root.get(dialog)
      if (attrs === undefined) {
        return yield* Effect.die(
          new Error("Account: the dialog popup must be an element")
        )
      }
      const labelledBy = attrs["aria-labelledby"]
      const describedBy = attrs["aria-describedby"]
      expect(labelledBy).toBeDefined()
      expect(describedBy).toBeDefined()
      if (labelledBy === undefined || describedBy === undefined) return
      yield* play.expect(Locator.attr("id", labelledBy))
        .toHaveText(english.title)
      yield* play.expect(Locator.attr("id", describedBy))
        .toHaveText(english.revokeHint)

      yield* play.expect(close).toHaveAttribute("type", "button")
      yield* play.expect(close).toHaveAttribute("data-variant", "ghost")
      yield* play.expect(close).toHaveAttribute("data-slot", "dialog-close")
      yield* play.expect(close).toHaveAttribute("class", /review-desk-account-close/u)
      yield* play.expect(
        Locator.inside(close, Locator.className("review-desk-account-sr-only"))
      ).toHaveText(english.close)
      const closeIcon = play.root.get(
        Locator.inside(close, Locator.tag("svg"))
      )
      expect(closeIcon._tag).toBe("Element")
      if (closeIcon._tag === "Element") {
        expect(closeIcon.attrs["viewBox"]).toBe("0 0 24 24")
        expect(closeIcon.attrs["aria-hidden"]).toBe("true")
        expect(closeIcon.attrs["stroke"]).toBe("currentColor")
      }
      yield* play.expect(
        Locator.inside(close, Locator.attr("d", "M18 6 6 18"))
      ).toHaveCount(1)
      yield* play.expect(
        Locator.inside(close, Locator.attr("d", "m6 6 12 12"))
      ).toHaveCount(1)

      yield* play.click(close)

      yield* play.expect(dialog).toBeAbsent()
      yield* play.expect(trigger).toHaveAttribute("aria-expanded", "false")
      yield* play.expect(trigger).toBeEnabled()
      expect(play.root.emitted).toStrictEqual([
        AccountEvents.ChangedOpen({ open: true }),
        AccountEvents.ChangedOpen({ open: false })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("closes on an outside press and resets the trigger", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Account, baseProps)
      const trigger = HtmlLocator.role("button", { name: english.open })
      const dialog = HtmlLocator.role("dialog", { name: english.title })

      yield* play.click(trigger)
      yield* play.expect(dialog).toExist()
      yield* play.click(Locator.attr("data-slot", "dialog-overlay"))
      yield* play.expect(dialog).toBeAbsent()
      yield* play.expect(trigger).toHaveAttribute("aria-expanded", "false")
      yield* play.expect(trigger).toBeEnabled()
      expect(play.root.emitted).toStrictEqual([
        AccountEvents.ChangedOpen({ open: true }),
        AccountEvents.ChangedOpen({ open: false })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("submits a trimmed nonblank key name and resets the field when the parent sets the created key", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Account, baseProps)
      const trigger = HtmlLocator.role("button", { name: english.open })
      const nameInput = HtmlLocator.label(english.keyName)
      const create = HtmlLocator.role("button", { name: english.create })
      const createdInput = HtmlLocator.label(english.created)

      yield* play.click(trigger)
      yield* play.expect(nameInput).toHaveAttribute("id", "name")
      yield* play.expect(nameInput).toHaveAttribute("name", "name")
      yield* play.expect(nameInput).toHaveAttribute("required")
      yield* play.expect(nameInput).toHaveValue("")
      yield* play.expect(createdInput).toBeAbsent()

      yield* play.submit(nameInput)
      yield* play.expectIgnored()
      yield* play.type(nameInput, "   ")
      yield* play.submit(nameInput)
      yield* play.expectIgnored()
      yield* play.expect(nameInput).toHaveValue("   ")

      yield* play.type(nameInput, "  Extension key  ")
      yield* play.expect(nameInput).toHaveValue("  Extension key  ")
      yield* play.click(create)
      yield* play.expect(nameInput).toHaveValue("  Extension key  ")
      yield* play.expect(createdInput).toBeAbsent()

      play.root.setProps(propsWith({ created: Redacted.make("sk_test_123") }))

      yield* play.expect(nameInput).toHaveValue("")
      yield* play.expect(createdInput).toExist()
      yield* play.expect(createdInput).toHaveValue("sk_test_123")
      yield* play.expect(createdInput).toHaveAttribute("readonly")
      const createdLabel = play.root.get(
        Locator.and(Locator.tag("label"), Locator.text(english.created))
      )
      const createdField = play.root.get(createdInput)
      if (
        createdLabel._tag !== "Element" ||
        createdField._tag !== "Element"
      ) {
        return yield* Effect.die(
          new Error("Account: the created key field must have a label")
        )
      }
      const createdId = createdField.attrs["id"]
      expect(createdId).toBeDefined()
      expect(createdId).not.toBe("name")
      expect(createdLabel.attrs["for"]).toBe(createdId)
      yield* play.expect(Locator.attr("data-slot", "field-description"))
        .toHaveText(english.copyHint)
      yield* play.type(nameInput, "Second draft")
      play.root.setProps(propsWith({ created: Redacted.make("sk_test_123") }))
      yield* play.expect(nameInput).toHaveValue("Second draft")
      expect(play.root.emitted).toStrictEqual([
        AccountEvents.ChangedOpen({ open: true }),
        AccountEvents.RequestedKeyCreation({ name: "Extension key" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it("requires the newly created secret in AccountProps to be Redacted", () => {
    const decode = Schema.decodeUnknownSync(AccountProps)

    expect(() =>
      decode({ labels: english, keys: [], created: "sk_test_plain" })
    ).toThrow()
    const decoded = decode({
      labels: english,
      keys: [],
      created: Redacted.make("sk_test_123")
    })
    expect(decoded.created).toBeDefined()
    if (decoded.created === undefined) return
    expect(Redacted.isRedacted(decoded.created)).toBe(true)
    expect(Redacted.value(decoded.created)).toBe("sk_test_123")
  })

  it.effect("shows the failure alert and disables every action while pending", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Account,
        propsWith({
          keys: [{ id: "key-1", name: "Extension" }],
          failed: true,
          pending: true
        })
      )
      const trigger = HtmlLocator.role("button", { name: english.open })
      const create = HtmlLocator.role("button", { name: english.create })
      const revoke = HtmlLocator.role("button", { name: english.revoke })
      const signOut = HtmlLocator.role("button", { name: english.signOut })
      const close = HtmlLocator.role("button", { name: english.close })

      yield* play.click(trigger)

      yield* play.expect(trigger).toBeEnabled()
      yield* play.expect(HtmlLocator.label(english.keyName)).toBeEnabled()
      yield* play.expect(create).toBeDisabled()
      const nameInput = HtmlLocator.label(english.keyName)
      yield* play.type(nameInput, "Extension")
      yield* play.submit(nameInput)
      yield* play.expect(nameInput).toHaveValue("Extension")
      expect(play.root.emitted).toStrictEqual([
        AccountEvents.ChangedOpen({ open: true })
      ])
      yield* play.expect(revoke).toBeDisabled()
      yield* play.expect(signOut).toBeDisabled()
      yield* play.expect(close).toBeEnabled()
      yield* play.expect(Locator.attr("role", "alert"))
        .toHaveText(english.failed)
      yield* play.expect(signOut).toHaveAttribute("data-variant", "secondary")
      yield* play.expect(revoke).toHaveAttribute("data-variant", "outline")
      yield* play.expect(
        Locator.inside(
          Locator.attr("data-slot", "dialog-footer"),
          signOut
        )
      ).toExist()

      yield* play.click(close)
      yield* play.expect(Locator.attr("role", "alert")).toBeAbsent()
      expect(play.root.emitted).toStrictEqual([
        AccountEvents.ChangedOpen({ open: true }),
        AccountEvents.ChangedOpen({ open: false })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("renders every key row and reports revocation and sign-out", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Account,
        propsWith({
          keys: [
            { id: "key-1", name: "Extension" },
            { id: "key-2", name: null },
            { id: "key-3" }
          ]
        })
      )
      const trigger = HtmlLocator.role("button", { name: english.open })
      const revoke = HtmlLocator.role("button", { name: english.revoke })
      const signOut = HtmlLocator.role("button", { name: english.signOut })
      const dialog = HtmlLocator.role("dialog", { name: english.title })

      yield* play.click(trigger)

      yield* play.expect(Locator.className("review-desk-account-key"))
        .toHaveCount(3)
      yield* play.expect(
        Locator.className("review-desk-account-key-name")
      ).toHaveCount(3)
      yield* play.expect(Locator.text("Extension")).toExist()
      yield* play.expect(revoke).toHaveCount(3)

      yield* play.click(signOut)
      yield* play.expect(dialog).toExist()
      expect(play.root.emitted).toStrictEqual([
        AccountEvents.ChangedOpen({ open: true }),
        AccountEvents.RequestedSignOut()
      ])

      play.root.setProps(
        propsWith({ keys: [{ id: "key-1", name: "Extension" }] })
      )
      yield* play.click(revoke)
      yield* play.expect(dialog).toExist()
      expect(play.root.emitted).toStrictEqual([
        AccountEvents.ChangedOpen({ open: true }),
        AccountEvents.RequestedSignOut(),
        AccountEvents.RequestedKeyRevocation({ keyId: "key-1" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("keeps the typed key name when the labels change in an open dialog", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Account, baseProps)
      const trigger = HtmlLocator.role("button", { name: english.open })
      const nameInput = HtmlLocator.label(english.keyName)

      yield* play.click(trigger)
      yield* play.type(nameInput, "Saved draft")

      play.root.setProps(
        propsWith({
          labels: hungarian,
          keys: [{ id: "key-1", name: "Extension" }]
        })
      )

      yield* play.expect(
        HtmlLocator.role("button", { name: hungarian.open })
      ).toExist()
      yield* play.expect(
        HtmlLocator.role("dialog", { name: hungarian.title })
      ).toExist()
      yield* play.expect(
        HtmlLocator.role("heading", { name: english.title })
      ).toBeAbsent()
      yield* play.expect(
        HtmlLocator.role("heading", { name: hungarian.title, level: 2 })
      ).toExist()
      yield* play.expect(Locator.attr("data-slot", "dialog-description"))
        .toHaveText(hungarian.revokeHint)
      yield* play.expect(
        HtmlLocator.role("button", { name: hungarian.create })
      ).toExist()
      yield* play.expect(
        HtmlLocator.role("button", { name: hungarian.revoke })
      ).toExist()
      yield* play.expect(
        HtmlLocator.role("button", { name: hungarian.signOut })
      ).toExist()
      yield* play.expect(
        HtmlLocator.role("button", { name: hungarian.close })
      ).toExist()
      yield* play.expect(HtmlLocator.label(hungarian.keyName))
        .toHaveValue("Saved draft")
      expect(play.root.emitted).toStrictEqual([
        AccountEvents.ChangedOpen({ open: true })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("starts closed after Back and keeps the created secret out of history state", () => {
    const history = Router.memoryHistory("/account")
    const appLayer = Router.memory({ routes: RestoreRoute, history }).pipe(
      Layer.provideMerge(TestHost.layer())
    )
    return Effect.gen(function*() {
      const router = yield* Router.Router
      const play = yield* HtmlPlay.make(RestoreAccountHarness, {
        route: RestoreRoute.Account()
      })
      const trigger = HtmlLocator.role("button", { name: english.open })
      const dialog = HtmlLocator.role("dialog", { name: english.title })
      const nameInput = HtmlLocator.label(english.keyName)
      const createdInput = HtmlLocator.label(english.created)

      yield* play.click(trigger)
      yield* play.expect(dialog).toExist()
      yield* play.expect(createdInput).toHaveValue(
        "sk_test_history_secret"
      )
      yield* play.type(nameInput, "Saved draft")

      yield* router.push(RestoreRoute.Other())
      yield* play.expect(Locator.text("Other page")).toExist()

      yield* router.back
      yield* play.expect(Locator.text("Other page")).toBeAbsent()
      yield* play.expect(dialog).toBeAbsent()
      yield* play.expect(trigger).toHaveAttribute("aria-expanded", "false")
      expect(JSON.stringify(history.current().state ?? {})).not.toContain(
        "sk_test_history_secret"
      )

      yield* play.click(trigger)
      yield* play.expect(nameInput).toHaveValue("")
    }).pipe(Effect.scoped, Effect.provide(appLayer))
  })
})
