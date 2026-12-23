import { expect, type Request } from "@playwright/test"
import { drag, editor, saveMark } from "./editor.ts"
import { markText, noteText, test } from "./fixture.ts"

test("keeps the edited mark text and controls intact through a rejected send", async ({ page, batch }) => {
  await batch.open()
  await saveMark(page, markText)
  const ui = editor(page)
  await ui.detail.getByRole("button", { name: "2. jelölés szerkesztése" }).click()
  const field = ui.detail.getByRole("textbox", { name: "A 2. jelölés szövege" })
  await field.fill(noteText)
  const before = await batch.read()
  const requested = Promise.withResolvers<Request>()
  const release = Promise.withResolvers<undefined>()
  await page.route("**/api/reviews/*/markers/*", async (route) => {
    requested.resolve(route.request())
    await release.promise
    await route.fallback({ postData: JSON.stringify({ note: " " }) })
  }, { times: 1 })
  try {
    await ui.save.click()
    await requested.promise
    await expect(field).toBeDisabled()
    await expect(ui.save).toBeDisabled()
    await expect(ui.colors.getByRole("button", { name: "Kék" })).toBeDisabled()
    await expect(ui.detail.getByRole("button", { name: "Mégse" })).toBeDisabled()
  } finally {
    release.resolve(undefined)
  }
  const edit = await requested.promise
  const refusal = await edit.response()
  expect(refusal?.status()).toBe(409)
  expect(await refusal?.json()).toStrictEqual({ _tag: "Refused", reason: "note" })
  await expect(page.locator('[data-slot="toast"] [data-slot="toast-description"]')).toHaveText(
    "Írj megjegyzést a folytatáshoz."
  )
  await expect(field).toHaveValue(noteText)
  await expect(ui.save).toBeEnabled()
  expect(await batch.read()).toStrictEqual(before)
  await ui.save.click()
  await expect(ui.detail).toBeFocused()
  const after = await batch.read()
  expect(after.markers.find((mark) => mark.author === "user")).toMatchObject({ note: noteText })
})

test("ignores a drag below the minimum frame size", async ({ page, batch }) => {
  await batch.open()
  const ui = editor(page)
  await ui.change.click()
  await ui.mark.fill(markText)
  await drag(page, ui.picture, undefined, { x: 0.105, y: 0.555 })
  await expect(ui.draft).toHaveCount(0)
  await expect(ui.save).toBeDisabled()
  await drag(page, ui.picture)
  await expect(ui.save).toBeEnabled()
})
