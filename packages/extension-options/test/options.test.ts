import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { HtmlLocator, HtmlPlay, HtmlScene } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import {
  Options,
  OptionsConnection,
  OptionsEvents,
  optionsLabels
} from "../src/options.ts"
import type {
  OptionsErrors,
  OptionsImages,
  OptionsLabels,
  OptionsProps
} from "../src/options.ts"
import { optionsLabels as optionsLabelsFromLabels } from "../src/labels.ts"
import { optionsLabels as optionsLabelsFromSettings } from "../src/settings.ts"

const address = "https://desk.example.com"
const account = "ada@example.test"
const storageError = "A beállítások mentése nem sikerült."
const addressError = "Érvénytelen Desk-cím."
const invalidAddress = { message: addressError, attempt: 1 }
const signInError = "A bejelentkezés megszakadt."

const images: OptionsImages = {
  logo: "/logo.svg",
  inverseLogo: "/logo-inverse.svg",
  mark: "/mark.svg"
}

const labelsHu: OptionsLabels = {
  heading: "Kapcsolat a Review Deskkel",
  description: "Add meg a Desk szerver címét a jelölések beküldéséhez.",
  address: "A Desk szerver címe",
  example: "https://desk.example.com",
  signIn: "Bejelentkezés",
  signingIn: "Bejelentkezés…",
  signOut: "Kijelentkezés",
  signedInAs: "Bejelentkezve:",
  save: "Mentés",
  saving: "Mentés…",
  saved: "Elmentve"
}

const labelsEn: OptionsLabels = {
  heading: "Connect to Review Desk",
  description: "Add the Desk server address to submit marks.",
  address: "Desk server address",
  example: "https://desk.example.com",
  signIn: "Sign in",
  signingIn: "Signing in…",
  signOut: "Sign out",
  signedInAs: "Signed in as",
  save: "Save",
  saving: "Saving…",
  saved: "Saved"
}

interface PropsOverrides {
  readonly address?: string
  readonly connection?: typeof OptionsConnection.Type
  readonly labels?: OptionsLabels
  readonly saving?: boolean
  readonly savedAddress?: string
  readonly errors?: OptionsErrors
}

const props = (overrides: PropsOverrides = {}): OptionsProps => ({
  address: overrides.address ?? address,
  connection: overrides.connection ?? OptionsConnection.Disconnected(),
  labels: overrides.labels ?? labelsHu,
  images,
  saving: overrides.saving ?? false,
  savedAddress: overrides.savedAddress ?? null,
  errors: overrides.errors ?? {}
})

const noEvents = (current: { readonly emitted: ReadonlyArray<unknown> }) => {
  expect(current.emitted).toStrictEqual([])
}

describe("Options", () => {
  it.effect("keeps the optionsLabels export on the options, labels and settings modules", () =>
    Effect.sync(() => {
      expect(optionsLabels).toBe(optionsLabelsFromLabels)
      expect(optionsLabels).toBe(optionsLabelsFromSettings)
    }))

  it.effect("renders the card, the address field and the shared controls without an API key field", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(Options, props())
      const heading = HtmlLocator.role("heading", {
        level: 1,
        name: labelsHu.heading
      })
      const addressInput = HtmlLocator.role("textbox", {
        name: labelsHu.address
      })
      const saveButton = HtmlLocator.role("button", { name: labelsHu.save })
      const signInButton = HtmlLocator.role("button", {
        name: labelsHu.signIn
      })

      scene
        .expect(Locator.tag("form")).toHaveAttributes({
          class: "review-desk-options",
          novalidate: ""
        })
        .expect(Locator.attr("data-slot", "card")).toHaveAttributes({
          class: "review-desk-card",
          "data-size": "default"
        })
        .expect(Locator.attr("data-slot", "card-header")).toExist()
        .expect(Locator.attr("data-slot", "card-title")).toHaveAttribute(
          "class",
          "review-desk-card-title review-desk-options-title"
        )
        .expect(heading).toHaveText(labelsHu.heading)
        .expect(Locator.className("review-desk-options-logo")).toHaveAttributes({
          viewBox: "0 0 128 128",
          "aria-hidden": "true"
        })
        .expect(Locator.attr("href", images.mark)).toExist()
        .expect(Locator.attr("data-slot", "card-description")).toHaveText(
          labelsHu.description
        )
        .expect(Locator.attr("data-slot", "card-content")).toExist()
        .expect(Locator.attr("data-slot", "card-footer")).toHaveAttribute(
          "class",
          "review-desk-card-footer review-desk-options-footer"
        )
        .expect(Locator.attr("data-slot", "field")).toHaveAttribute(
          "data-invalid",
          false
        )
        .expect(Locator.attr("data-slot", "field-label")).toHaveText(
          labelsHu.address
        )
        .expect(addressInput).toHaveAttributes({
          id: "desk-server-url",
          name: "desk-server-url",
          type: "url",
          required: "",
          spellcheck: "false",
          autocomplete: "off",
          placeholder: labelsHu.example,
          "aria-invalid": "false",
          class: "review-desk-input review-desk-options-address-input"
        })
        .expect(addressInput).toHaveAttribute("aria-describedby", false)
        .expect(addressInput).toHaveAttribute("readonly", false)
        .expect(addressInput).toHaveValue(address)
        .expect(addressInput).toBeEnabled()
        .expect(Locator.attr("data-slot", "field-error")).toBeAbsent()
        .expect(Locator.attr("data-slot", "alert")).toBeAbsent()
        .expect(Locator.attr("type", "password")).toBeAbsent()
        .expect(Locator.attr("id", "desk-key")).toBeAbsent()
        .expect(Locator.attr("name", "desk-key")).toBeAbsent()
        .expect(Locator.attr("data-slot", "field-description")).toBeAbsent()
        .expect(Locator.text("API-kulcs")).toBeAbsent()
        .expect(HtmlLocator.role("textbox")).toHaveCount(1)
        .expect(Locator.attr("data-slot", "options-connection")).toExist()
        .expect(Locator.attr("data-slot", "options-account")).toBeAbsent()
        .expect(signInButton).toHaveAttributes({
          type: "button",
          "data-slot": "button",
          "data-variant": "default",
          class: "review-desk-button review-desk-options-sign-in"
        })
        .expect(signInButton).toBeEnabled()
        .expect(saveButton).toHaveAttributes({
          type: "submit",
          "data-slot": "button",
          "data-variant": "default",
          class: "review-desk-button review-desk-options-save"
        })
        .expect(saveButton).toBeEnabled()
        .expect(
          Locator.inside(
            Locator.className("review-desk-options-save"),
            Locator.tag("svg")
          )
        ).toHaveAttributes({
          "aria-hidden": "true",
          "data-icon": "inline-start",
          "stroke-width": "1.75"
        })
        .expect(HtmlLocator.role("button")).toHaveCount(2)
        .expect(Locator.tag("output")).toHaveAttributes({
          class: "review-desk-options-feedback"
        })
        .expect(Locator.tag("output")).toHaveText("")
        .expect(Locator.text(labelsHu.saved)).toBeAbsent()
        .expect(Locator.text(labelsHu.signOut)).toBeAbsent()

      scene
        .props((current) => ({ ...current, labels: labelsEn }))
        .expect(
          HtmlLocator.role("heading", { level: 1, name: labelsEn.heading })
        ).toHaveText(labelsEn.heading)
        .expect(Locator.attr("data-slot", "card-description")).toHaveText(
          labelsEn.description
        )
        .expect(Locator.attr("data-slot", "field-label")).toHaveText(
          labelsEn.address
        )
        .expect(
          HtmlLocator.role("textbox", { name: labelsEn.address })
        ).toHaveValue(address)
        .expect(
          HtmlLocator.role("textbox", { name: labelsEn.address })
        ).toHaveAttribute("placeholder", labelsEn.example)
        .expect(HtmlLocator.role("button", { name: labelsEn.signIn })).toExist()
        .expect(HtmlLocator.role("button", { name: labelsEn.save })).toExist()
        .expect(Locator.text("API key")).toBeAbsent()
        .expect(Locator.text(labelsHu.save)).toBeAbsent()
        .expect(Locator.text(labelsHu.signIn)).toBeAbsent()
    }))

  it.effect("reports address edits, saving and sign-in as separate events", () =>
    Effect.gen(function*() {
      const nextAddress = "https://new.example.com"
      const scene = yield* HtmlScene.make(Options, props())
      const addressInput = HtmlLocator.role("textbox", {
        name: labelsHu.address
      })
      const saveButton = HtmlLocator.role("button", { name: labelsHu.save })
      const signInButton = HtmlLocator.role("button", {
        name: labelsHu.signIn
      })

      scene
        .type(addressInput, nextAddress)
        .emitted(
          OptionsEvents.RequestedAddressChange({ address: nextAddress })
        )
        .check(noEvents)
        .click(saveButton)
        .emitted(OptionsEvents.RequestedSave({ address }))
        .check(noEvents)
        .click(signInButton)
        .emitted(OptionsEvents.RequestedSignIn({ address }))
        .check(noEvents)
    }))

  it.effect("shows the saving state, hides the saved feedback while saving and shows it after a clean save", () =>
    Effect.gen(function*() {
      const nextAddress = "https://new.example.com"
      const play = yield* HtmlPlay.make(Options, props())
      const addressInput = HtmlLocator.role("textbox", {
        name: labelsHu.address
      })
      const saveButton = Locator.className("review-desk-options-save")
      const feedback = Locator.tag("output")

      yield* play.click(HtmlLocator.role("button", { name: labelsHu.save }))
      expect(play.root.emitted).toStrictEqual([
        OptionsEvents.RequestedSave({ address })
      ])

      play.root.setProps(props({ saving: true }))
      yield* play.expect(addressInput).toHaveAttribute("readonly")
      yield* play.expect(addressInput).toHaveValue(address)
      yield* play.expect(saveButton).toBeDisabled()
      yield* play
        .expect(HtmlLocator.role("button", { name: labelsHu.saving }))
        .toBeDisabled()
      yield* play.expect(Locator.attr("data-slot", "spinner")).toHaveAttributes({
        class: "review-desk-spinner",
        role: "status",
        "aria-label": labelsHu.saving,
        "aria-hidden": "true",
        "data-icon": "inline-start"
      })
      yield* play.expect(feedback).toHaveText("")
      yield* play.expect(Locator.text(labelsHu.saved)).toBeAbsent()

      yield* play.type(addressInput, "https://ignored.example.com")
      yield* play.submit(Locator.tag("form"))
      yield* play.expect(addressInput).toHaveValue(address)
      expect(play.root.emitted).toStrictEqual([
        OptionsEvents.RequestedSave({ address })
      ])

      play.root.setProps(props({ saving: false, savedAddress: address }))
      yield* play.expect(feedback).toHaveText(labelsHu.saved)
      yield* play
        .expect(Locator.className("review-desk-options-feedback-icon"))
        .toHaveAttribute("aria-hidden", "true")
      yield* play.expect(saveButton).toBeEnabled()
      yield* play.expect(saveButton).toHaveAccessibleName(labelsHu.save)
      yield* play.expect(addressInput).toHaveAttribute("readonly", false)
      yield* play.expect(Locator.attr("data-slot", "spinner")).toBeAbsent()
      yield* play
        .expect(HtmlLocator.role("button", { name: labelsHu.save }))
        .toExist()

      yield* play.type(addressInput, nextAddress)
      expect(play.root.emitted).toStrictEqual([
        OptionsEvents.RequestedSave({ address }),
        OptionsEvents.RequestedAddressChange({ address: nextAddress })
      ])
      play.root.setProps(props({ address: nextAddress, savedAddress: address }))
      yield* play.expect(feedback).toHaveText("")
      yield* play.expect(Locator.text(labelsHu.saved)).toBeAbsent()
      yield* play.expect(addressInput).toHaveValue(nextAddress)
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("shows the address error, the storage alert and their attributes", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(
        Options,
        props({
          errors: { address: invalidAddress, storage: storageError }
        })
      )
      const addressInput = HtmlLocator.role("textbox", {
        name: labelsHu.address
      })

      scene
        .expect(Locator.attr("data-slot", "field")).toHaveAttribute(
          "data-invalid",
          "true"
        )
        .expect(addressInput).toHaveAttributes({
          "aria-invalid": "true",
          "aria-describedby": "desk-address-error"
        })
        .expect(Locator.attr("id", "desk-address-error")).toHaveAttributes({
          role: "alert",
          "data-slot": "field-error",
          class: "review-desk-field-error"
        })
        .expect(Locator.attr("id", "desk-address-error")).toHaveText(
          addressError
        )
        .expect(Locator.attr("data-slot", "alert")).toHaveAttributes({
          role: "alert",
          "data-variant": "destructive",
          class: "review-desk-alert"
        })
        .expect(Locator.attr("data-slot", "alert")).toHaveText(storageError)
        .expect(
          Locator.inside(
            Locator.attr("data-slot", "alert"),
            Locator.tag("svg")
          )
        ).toHaveAttributes({
          "aria-hidden": "true",
          "stroke-width": "1.75"
        })

      scene
        .props((current) => ({
          ...current,
          errors: { storage: storageError }
        }))
        .expect(Locator.attr("data-slot", "field")).toHaveAttribute(
          "data-invalid",
          false
        )
        .expect(addressInput).toHaveAttribute("aria-invalid", "false")
        .expect(addressInput).toHaveAttribute("aria-describedby", false)
        .expect(Locator.attr("data-slot", "field-error")).toBeAbsent()
        .expect(Locator.attr("data-slot", "alert")).toHaveText(storageError)
    }))

  it.effect("focuses the address field after a save fails with an address error and keeps it away for a storage error", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Options, props({ saving: true }))
      const addressInput = HtmlLocator.role("textbox", {
        name: labelsHu.address
      })
      const feedback = Locator.tag("output")

      play.root.setProps(
        props({ saving: false, errors: { storage: storageError } })
      )
      yield* play.expect(Locator.attr("data-slot", "alert")).toHaveText(
        storageError
      )
      yield* play.expect(addressInput).toBeFocused(false)
      yield* play.expect(Locator.text(labelsHu.saved)).toBeAbsent()
      yield* play.expect(Locator.attr("data-slot", "field-error")).toBeAbsent()

      play.root.setProps(props({ saving: false, errors: {} }))
      play.root.setProps(props({ saving: true }))
      yield* play.expect(Locator.attr("data-slot", "spinner")).toExist()
      play.root.setProps(props({ saving: false, savedAddress: address }))
      yield* play.expect(feedback).toHaveText(labelsHu.saved)
      yield* play.expect(addressInput).toBeFocused(false)

      play.root.setProps(props({ saving: true }))
      yield* play.expect(feedback).toHaveText("")
      play.root.setProps(
        props({ saving: false, errors: { address: invalidAddress } })
      )
      yield* play.expect(Locator.attr("id", "desk-address-error")).toHaveText(
        addressError
      )
      yield* play.expect(feedback).toHaveText("")
      yield* play.expect(Locator.text(labelsHu.saved)).toBeAbsent()
      yield* play.expect(addressInput).toBeFocused()
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("returns focus on another rejection of the same address without an intermediate render", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Options, props({ errors: { address: invalidAddress } }))
      const input = HtmlLocator.role("textbox", { name: labelsHu.address })
      yield* play.expect(input).toBeFocused(false)
      play.root.setProps(props({ errors: { address: { ...invalidAddress } } }))
      yield* play.expect(input).toBeFocused(false)
      play.root.setProps(props({ errors: { address: { message: addressError, attempt: 2 } } }))
      yield* play.expect(input).toBeFocused()
      yield* play.expect(Locator.attr("id", "desk-address-error")).toHaveText(addressError)
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("focuses the address field when an address error appears outside a save", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Options, props())
      const addressInput = HtmlLocator.role("textbox", {
        name: labelsHu.address
      })

      yield* play.expect(addressInput).toBeFocused(false)
      play.root.setProps(props({ errors: { address: invalidAddress } }))
      yield* play.expect(Locator.attr("id", "desk-address-error")).toHaveText(
        addressError
      )
      yield* play.expect(addressInput).toBeFocused()

      play.root.setProps(props({ errors: {} }))
      yield* play.expect(Locator.attr("data-slot", "field-error")).toBeAbsent()
      yield* play.expect(addressInput).toBeFocused()
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("offers one sign-in button with the failure reason and retries when disconnected", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(
        Options,
        props({ errors: { signIn: signInError } })
      )
      const signInButton = HtmlLocator.role("button", {
        name: labelsHu.signIn
      })

      scene
        .expect(Locator.attr("data-slot", "alert")).toHaveAttributes({
          role: "alert",
          "data-variant": "destructive",
          class: "review-desk-alert"
        })
        .expect(Locator.attr("data-slot", "alert")).toHaveText(signInError)
        .expect(
          Locator.inside(
            Locator.attr("data-slot", "alert"),
            Locator.tag("svg")
          )
        ).toExist()
        .expect(signInButton).toHaveAttributes({
          type: "button",
          "data-slot": "button",
          "data-variant": "default",
          class: "review-desk-button review-desk-options-sign-in"
        })
        .expect(signInButton).toBeEnabled()
        .expect(HtmlLocator.role("button", { name: labelsHu.signOut }))
        .toBeAbsent()
        .expect(Locator.attr("data-slot", "options-account")).toBeAbsent()
        .expect(Locator.text(labelsHu.signedInAs)).toBeAbsent()
        .expect(HtmlLocator.role("button")).toHaveCount(2)
        .click(signInButton)
        .emitted(OptionsEvents.RequestedSignIn({ address }))
        .check(noEvents)
        .click(signInButton)
        .emitted(OptionsEvents.RequestedSignIn({ address }))
        .check(noEvents)
    }))

  it.effect("keeps the sign-in button focusable while disabled and shows the spinner while signing in", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(
        Options,
        props({
          connection: OptionsConnection.SigningIn(),
          errors: { signIn: signInError }
        })
      )
      const signingInButton = HtmlLocator.role("button", {
        name: labelsHu.signingIn
      })

      scene
        .expect(signingInButton).toBeEnabled()
        .expect(signingInButton).toHaveAttributes({
          type: "button",
          "data-slot": "button",
          "data-variant": "default",
          class: "review-desk-button review-desk-options-sign-in",
          "aria-disabled": "true",
          disabled: false
        })
        .expect(signingInButton).toHaveAttribute("data-disabled")
        .expect(Locator.attr("data-slot", "spinner")).toHaveAttributes({
          class: "review-desk-spinner",
          role: "status",
          "aria-label": labelsHu.signingIn,
          "aria-hidden": "true",
          "data-icon": "inline-start"
        })
        .expect(
          Locator.inside(signingInButton, Locator.tag("svg"))
        ).toExist()
        .expect(Locator.attr("data-slot", "alert")).toBeAbsent()
        .expect(HtmlLocator.role("button", { name: labelsHu.signIn }))
        .toBeAbsent()
        .expect(HtmlLocator.role("button", { name: labelsHu.signOut }))
        .toBeAbsent()
        .expect(HtmlLocator.role("button")).toHaveCount(2)
    }))

  it.effect("shows the connected account and reports sign-out from it", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(
        Options,
        props({
          connection: OptionsConnection.Connected({ account }),
          errors: { signIn: signInError }
        })
      )
      const signOutButton = HtmlLocator.role("button", {
        name: labelsHu.signOut
      })

      scene
        .expect(
          Locator.className("review-desk-options-account-text")
        ).toHaveText(`${labelsHu.signedInAs} ${account}`)
        .expect(Locator.className("review-desk-options-account-label"))
        .toHaveText(labelsHu.signedInAs)
        .expect(Locator.className("review-desk-options-account-name"))
        .toHaveText(account)
        .expect(signOutButton).toHaveAttributes({
          type: "button",
          "data-slot": "button",
          "data-variant": "outline",
          class: "review-desk-button review-desk-options-sign-out"
        })
        .expect(signOutButton).toBeEnabled()
        .expect(HtmlLocator.role("button", { name: labelsHu.signIn }))
        .toBeAbsent()
        .expect(HtmlLocator.role("button", { name: labelsHu.signingIn }))
        .toBeAbsent()
        .expect(Locator.attr("data-slot", "spinner")).toBeAbsent()
        .expect(Locator.attr("data-slot", "alert")).toBeAbsent()
        .expect(HtmlLocator.role("button")).toHaveCount(2)
        .click(signOutButton)
        .emitted(OptionsEvents.RequestedSignOut())
        .check(noEvents)
    }))

  it.effect("keeps saving and sign-in independent while either operation is in progress", () =>
    Effect.gen(function*() {
      const savingScene = yield* HtmlScene.make(Options, props({ saving: true }))
      const signInButton = HtmlLocator.role("button", {
        name: labelsHu.signIn
      })

      savingScene
        .expect(Locator.className("review-desk-options-save")).toBeDisabled()
        .expect(signInButton).toBeEnabled()
        .click(signInButton)
        .emitted(OptionsEvents.RequestedSignIn({ address }))
        .check(noEvents)

      const signingInScene = yield* HtmlScene.make(
        Options,
        props({ connection: OptionsConnection.SigningIn() })
      )
      const saveButton = HtmlLocator.role("button", { name: labelsHu.save })

      signingInScene
        .expect(saveButton).toBeEnabled()
        .expect(HtmlLocator.role("button", { name: labelsHu.signingIn }))
        .toHaveAttributes({
          "aria-disabled": "true",
          disabled: false
        })
        .click(saveButton)
        .emitted(OptionsEvents.RequestedSave({ address }))
        .check(noEvents)
    }))

  it.effect("keeps focus on the connection control through sign-in, a failed attempt and sign-out", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Options, props())
      const signInButton = HtmlLocator.role("button", {
        name: labelsHu.signIn
      })
      const signingInButton = HtmlLocator.role("button", {
        name: labelsHu.signingIn
      })
      const signOutButton = HtmlLocator.role("button", {
        name: labelsHu.signOut
      })

      yield* play.click(signInButton)
      expect(play.root.emitted).toStrictEqual([
        OptionsEvents.RequestedSignIn({ address })
      ])
      yield* play.expect(signInButton).toBeFocused()

      play.root.setProps(props({ connection: OptionsConnection.SigningIn() }))
      yield* play.expect(signingInButton).toBeFocused()
      yield* play.expect(signingInButton).toHaveAttributes({
        type: "button",
        "data-slot": "button",
        "data-variant": "default",
        class: "review-desk-button review-desk-options-sign-in",
        "aria-disabled": "true",
        disabled: false
      })
      yield* play.expect(signingInButton).toHaveAttribute("data-disabled")

      play.root.setProps(
        props({
          connection: OptionsConnection.Disconnected(),
          errors: { signIn: signInError }
        })
      )
      yield* play.expect(signInButton).toBeFocused()
      yield* play.expect(Locator.attr("data-slot", "alert")).toHaveText(
        signInError
      )

      yield* play.click(signInButton)
      expect(play.root.emitted).toStrictEqual([
        OptionsEvents.RequestedSignIn({ address }),
        OptionsEvents.RequestedSignIn({ address })
      ])

      play.root.setProps(props({ connection: OptionsConnection.SigningIn() }))
      yield* play.expect(signingInButton).toBeFocused()

      play.root.setProps(
        props({ connection: OptionsConnection.Connected({ account }) })
      )
      yield* play.expect(signOutButton).toBeFocused()

      yield* play.click(signOutButton)
      expect(play.root.emitted).toStrictEqual([
        OptionsEvents.RequestedSignIn({ address }),
        OptionsEvents.RequestedSignIn({ address }),
        OptionsEvents.RequestedSignOut()
      ])
      yield* play.expect(signOutButton).toBeFocused()

      play.root.setProps(props({ connection: OptionsConnection.Disconnected() }))
      yield* play.expect(signInButton).toBeFocused()
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("keeps focus away from the connection control on delayed and external connection changes", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Options, props())
      const addressInput = HtmlLocator.role("textbox", {
        name: labelsHu.address
      })
      const saveButton = HtmlLocator.role("button", { name: labelsHu.save })
      const signInButton = HtmlLocator.role("button", {
        name: labelsHu.signIn
      })
      const signingInButton = HtmlLocator.role("button", {
        name: labelsHu.signingIn
      })
      const signOutButton = HtmlLocator.role("button", {
        name: labelsHu.signOut
      })

      yield* play.click(signInButton)
      yield* play.focus(addressInput)
      yield* play.expect(addressInput).toBeFocused()

      play.root.setProps(props({ connection: OptionsConnection.SigningIn() }))
      yield* play.expect(addressInput).toBeFocused()
      yield* play.expect(signingInButton).toBeFocused(false)

      play.root.setProps(
        props({ connection: OptionsConnection.Connected({ account }) })
      )
      yield* play.expect(addressInput).toBeFocused()
      yield* play.expect(signOutButton).toBeFocused(false)

      yield* play.focus(saveButton)
      yield* play.expect(saveButton).toBeFocused()
      play.root.setProps(props({ connection: OptionsConnection.Disconnected() }))
      yield* play.expect(saveButton).toBeFocused()
      yield* play.expect(signInButton).toBeFocused(false)
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))
})
