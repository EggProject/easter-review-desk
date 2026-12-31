import { expect, type Locator, type Page } from "@playwright/test"
import { queue } from "@easter-review-desk/test-fixtures/review-flows/shell-navigation/queue"
import { seedDesk } from "@easter-review-desk/test-fixtures/review-flows/shell-navigation/decisions"
import { focus, leave } from "../../../goldens/review-flows/shell-navigation/shell.ts"
import { readFilterChips, readRowIds } from "../../inbox/read.ts"
import * as prototype from "../../../goldens/review-flows/shell-navigation/prototype.ts"
import { draft, noteField, openReview, question, startDraft, title } from "./review.ts"
import { seededTest } from "../shared/service.ts"

const test = seededTest(seedDesk, queue.clock)
test.use({ viewport: queue.viewport, colorScheme: queue.colorScheme })

const list = (page: Page) => page.locator('section[aria-label="Várakozók"]')
const draw = (page: Page) => page.getByRole("button", { name: "Jelölés rajzolása" })
const restore = (page: Page) => page.getByRole("button", { name: /^Kilépés a teljes képernyőből/ })

interface Target {
  readonly name: "panel tab" | "decision radio"
  readonly control: (page: Page) => Locator
  // The focused control's own state: the focused and the selected or checked control of its group.
  readonly read: (page: Page) => Promise<Record<string, unknown>>
  readonly field: (page: Page) => Locator
  readonly showField: (page: Page) => Promise<void>
  readonly keys: readonly string[]
}

const tabs: Target = {
  name: "panel tab",
  control: (page) => page.getByRole("tab", { name: "Döntés", exact: true }),
  read: (page) => page.getByRole("tablist").first().evaluate((list) => ({
    focused: list.contains(document.activeElement) ? document.activeElement?.textContent : null,
    selected: list.querySelector('[aria-selected="true"]')?.textContent,
  })),
  field: (page) => page.getByRole("textbox", { name: "Új megjegyzés az egész tételhez" }),
  showField: async (page) => { await page.getByRole("tab", { name: /^Megjegyzések/ }).click() },
  keys: focus.tabKeys,
}

const radios: Target = {
  name: "decision radio",
  control: (page) => page.getByRole("radio", { name: leave.option }),
  read: (page) => page.getByRole("radiogroup").first().evaluate((group) => ({
    focused: group.contains(document.activeElement) ? document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.textContent : null,
    checked: [...group.querySelectorAll('[role="radio"]')].map((radio) => radio.getAttribute("aria-checked")),
  })),
  field: (page) => page.getByRole("textbox", { name: "Megjegyzés vagy kért változtatás" }),
  showField: async () => {},
  keys: focus.radioKeys,
}

async function press(page: Page, target: Target) {
  await target.control(page).focus()
  await expect(target.control(page)).toBeFocused()
  const states = [await target.read(page)]
  for (const key of target.keys) {
    await page.keyboard.press(key)
    states.push({ key, title: await title(page).textContent(), ...await target.read(page) })
  }
  return states
}

async function escapeDraft(page: Page, opener: Locator) {
  const before = await startDraft(page, leave.note)
  await opener.focus()
  await expect(opener).toBeFocused()
  await page.keyboard.press("]")
  await expect(question(page)).toBeVisible()

  await page.keyboard.press("Escape")
  await expect(question(page)).toBeHidden()
  await expect(draft(page)).toBeVisible()
  await expect(noteField(page)).toHaveValue(before.note)
  await expect(opener).toBeVisible()
  await expect(opener).toBeFocused()

  await page.keyboard.press("Escape")
  await expect(draft(page)).toHaveCount(0)
  await expect(draw(page)).toBeFocused()
}

for (const target of [tabs, radios]) {
  test(`the focused ${target.name} answers arrows, Enter, Space and Escape`, async ({ page, deskUrl }) => {
    const reference = prototype.focus[target.name]
    await page.clock.setFixedTime(new Date(queue.clock))
    await page.goto(deskUrl)
    await openReview(page, leave.review)
    expect(await press(page, target)).toEqual(reference)

    await target.showField(page)
    await target.field(page).click()
    await target.field(page).fill(focus.text)
    await page.keyboard.press("Escape")
    await expect(target.field(page)).toHaveValue(focus.text)
    await expect(title(page)).toHaveText(leave.review)
    await target.field(page).fill("")

    await target.control(page).focus()
    await page.keyboard.press("Escape")
    await expect(title(page)).toHaveCount(0)
    await expect(list(page)).toBeVisible()

    await openReview(page, leave.review)
    await escapeDraft(page, target.control(page))
    await page.keyboard.press("Escape")
    await expect(title(page)).toHaveCount(0)
    await expect(list(page)).toBeVisible()

    await openReview(page, leave.review)
    await page.locator("header", { has: title(page) }).getByRole("button", { name: "Teljes képernyő", exact: true }).click()
    await expect(restore(page)).toBeVisible()
    // Fullscreen hides the panel and makes it inert. Its tab and radio can only take focus again after exit.
    await expect(target.control(page)).toBeHidden()
    await escapeDraft(page, restore(page))
    await expect(restore(page)).toBeVisible()

    await page.keyboard.press("Escape")
    await expect(restore(page)).toBeHidden()
    await expect(draw(page)).toBeFocused()
    await expect(title(page)).toHaveText(leave.review)

    await target.control(page).focus()
    await expect(target.control(page)).toBeFocused()
    await page.keyboard.press("Escape")
    await expect(title(page)).toHaveCount(0)
    await expect(list(page)).toBeVisible()
  })
}

test("queue search Escape, session filtering and assignment options use the sample data", async ({ page, deskUrl, seed }) => {
  const escape = async () => {
    const search = page.getByPlaceholder("Keresés a tételek között")
    await search.fill(focus.text)
    await page.keyboard.press("Escape")
    await expect(list(page)).toBeVisible()
    return search.inputValue()
  }
  const reference = prototype.focus.escape
  const { snapshot, savedId } = seed
  await page.clock.setFixedTime(new Date(queue.clock))
  await page.goto(deskUrl)
  expect(await escape()).toBe(reference)
  await page.getByPlaceholder("Keresés a tételek között").clear()
  const badge = page.getByRole("button", { name: "Szűrés erre a sessionre: s-w27", exact: true })
  await page.locator('[id^="inbox-row-"]', { has: page.getByText(leave.review, { exact: true }) }).click()
  await expect(badge).toHaveText("s-w27")
  await badge.click()
  expect(await readFilterChips(page)).toEqual({ session: "s-w27" })
  const waiting = snapshot.reviews.filter((review) => review.status === "waiting-user" && review.sessionId === "s-w27")
  expect((await readRowIds(page)).sort()).toEqual(waiting.map(({ id }) => savedId(id)).sort())

  await page.getByRole("button", { name: "Beküldések", exact: true }).click()
  await page.getByRole("button", { name: /^Hozzárendelés:/ }).first().click()
  await page.getByRole("combobox", { name: "Munkamenet" }).click()
  const ids = [...new Set(snapshot.reviews.map(({ sessionId }) => sessionId))]
  const options = page.getByRole("option")
  await expect(options).toHaveCount(ids.length + 1)
  expect((await options.allInnerTexts()).sort()).toEqual(["Nincs megadva", ...ids].sort())
})
