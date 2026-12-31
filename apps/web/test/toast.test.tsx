import { renderToStaticMarkup } from "react-dom/server"
import { toast as sonner } from "sonner"
import { afterEach, expect, it } from "vitest"
import { errorText, toastTitle } from "@easter-review-desk/review-state/lib/feedback"
import { ResponseError } from "@easter-review-desk/review-state/lib/response-error"
import { testTranslations } from "@easter-review-desk/i18n/testing"
import { Spinner } from "../src/components/ui/spinner"
import { toast, Toaster } from "../src/components/ui/toast"

afterEach(() => {
  sonner.dismiss()
})

it("keeps the application mounted beside a polite notification region", async () => {
  const translations = await testTranslations("hu")
  const app = <Toaster>Várakozók</Toaster>
  const markup = renderToStaticMarkup(app)
  expect(markup).toContain("Várakozók")
  expect(markup).toContain('aria-live="polite"')
  expect(markup).toContain('aria-label="Értesítések ')
  await translations.changeLanguage("en")
  const updated = renderToStaticMarkup(app)
  expect(updated).toContain('aria-label="Notifications ')
  expect(updated).toContain("Várakozók")
})

it.each([
  ["error", "Hiba", "Error"],
  ["warning", "Figyelmeztetés", "Warning"],
  ["success", "Siker", "Success"],
  ["info", "Értesítés", "Notification"],
] as const)("identifies %s notifications and renders server messages as plain text", async (type, label, english) => {
  const translations = await testTranslations("hu")
  const id = toast.add({ type, title: "Döntés", description: "<status>" })
  const notification = sonner.getToasts().find((item) => item.id === id)
  if (!notification || !("jsx" in notification)) throw new Error("Missing notification")
  const markup = renderToStaticMarkup(notification.jsx)
  expect(markup).toContain(`aria-label="${label}"`)
  expect(markup).toContain("Döntés")
  expect(markup).toContain("&lt;status&gt;")
  expect(markup).toContain('aria-label="Értesítés bezárása"')
  await translations.changeLanguage("en")
  const updated = renderToStaticMarkup(notification.jsx)
  expect(updated).toContain(`aria-label="${english}"`)
  expect(updated).toContain('aria-label="Close notification"')
  expect(updated).toContain("Döntés")
  expect(updated).toContain("&lt;status&gt;")
})

it.each([
  ["languageSaveError", "A nyelv mentése nem sikerült.", "Could not save the language."],
  ["themeSaveError", "A téma mentése nem sikerült.", "Could not save the theme."],
] as const)("translates the existing %s title when the language changes", async (name, hungarian, english) => {
  const translations = await testTranslations("hu")
  const title = toastTitle(name)
  expect(renderToStaticMarkup(title)).toBe(hungarian)
  await translations.changeLanguage("en")
  expect(renderToStaticMarkup(title)).toBe(english)
})

it("translates the error and action inside the same notification when the language changes", async () => {
  const translations = await testTranslations("hu")
  const id = toast.add({
    type: "error",
    title: toastTitle("markFailed"),
    description: errorText(new ResponseError({ _tag: "Refused", reason: "note" })),
    actionProps: { children: <Spinner />, onClick: () => { sonner.dismiss() } },
  })
  const notification = sonner.getToasts().find((item) => item.id === id)
  if (!notification || !("jsx" in notification)) throw new Error("Missing notification")
  const markup = renderToStaticMarkup(notification.jsx)
  expect(markup).toContain("A jelölés mentése nem sikerült")
  expect(markup).toContain("Írj megjegyzést a folytatáshoz.")
  expect(markup).toContain('aria-label="Betöltés"')
  await translations.changeLanguage("en")
  const updated = renderToStaticMarkup(notification.jsx)
  expect(updated).toContain("Couldn’t save the mark")
  expect(updated).toContain("Add a comment to continue.")
  expect(updated).toContain('aria-label="Loading"')
  expect(updated).not.toContain("Refused")
})
