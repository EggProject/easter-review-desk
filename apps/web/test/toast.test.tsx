import { renderToStaticMarkup } from "react-dom/server"
import { toast as sonner } from "sonner"
import { afterEach, expect, it } from "vitest"
import { toast, Toaster } from "../src/components/ui/toast"

afterEach(() => {
  sonner.dismiss()
})

it("keeps the application mounted beside a polite notification region", () => {
  const markup = renderToStaticMarkup(<Toaster>Várakozók</Toaster>)
  expect(markup).toContain("Várakozók")
  expect(markup).toContain('aria-live="polite"')
})

it.each([
  ["error", "Hiba"],
  ["warning", "Figyelmeztetés"],
  ["success", "Siker"],
] as const)("identifies %s notifications and renders server messages as plain text", (type, label) => {
  const id = toast.add({ type, title: "Döntés", description: "<status>" })
  const notification = sonner.getToasts().find((item) => item.id === id)
  if (!notification || !("jsx" in notification)) throw new Error("Missing notification")
  const markup = renderToStaticMarkup(notification.jsx)
  expect(markup).toContain(`aria-label="${label}"`)
  expect(markup).toContain("Döntés")
  expect(markup).toContain("&lt;status&gt;")
  expect(markup).toContain('aria-label="Close toast"')
})
