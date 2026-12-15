import { mkdir } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { expect, test as base, type Locator, type Page } from "@playwright/test"
import { Schema } from "effect"
import { startService } from "../../src/browser/service.ts"
import {
  arrowReviewId, controlReviewId, mobileReviewId, priceDecisionId, priceDecisionNote, priceDecisionOption,
  priceReviewId,
} from "./snapshot.ts"

const decodeLine = Schema.decodeUnknownSync(Schema.Struct({ url: Schema.String }))
const evidence = new URL("../../../../docs/evidence/issue-39/", import.meta.url)

const test = base.extend<object, { deskUrl: string }>({
  deskUrl: [async ({}, use) => {
    const service = await startService("packages/test-kit/browser/command-palette/serve.ts")
    try {
      await use(decodeLine(service.line).url)
    } finally {
      await service.stop()
    }
  }, { scope: "worker" }],
  page: async ({ page }, use) => {
    await page.emulateMedia({ colorScheme: "light" })
    await use(page)
  },
})

const palette = (page: Page) => page.getByRole("dialog", { name: "Keresés" })
const search = (page: Page) => palette(page).getByPlaceholder("Keresés...")
const group = (page: Page, name: string) => palette(page).getByRole("group", { name, exact: true })
const question = (page: Page) => page.getByRole("alertdialog", { name: "Eldobod a félkész megjegyzést?" })
const note = (page: Page) => page.locator("#mark-note-input")
const screen = (page: Page) => page.getByTestId("fixture-screen")
const hit = (scope: Locator, value: string) => scope.locator(`[cmdk-item][data-value="${value}"]`)

async function open(page: Page, deskUrl: string, query = "") {
  await page.goto(`${deskUrl}/${query}`)
  await expect(screen(page)).toBeVisible()
}

async function startDraft(page: Page) {
  await page.getByRole("button", { name: "Jelölőűrlap nyitása" }).click()
  await note(page).fill("Félkész jelölés")
}

async function searchFor(page: Page, text: string) {
  await page.keyboard.press("Control+K")
  await expect(search(page)).toBeFocused()
  await search(page).fill(text)
}

async function shoot(page: Page, name: string) {
  await mkdir(evidence, { recursive: true })
  await page.screenshot({ path: fileURLToPath(new URL(name, evidence)), animations: "disabled" })
}

test("opens Keresés with Ctrl+K or Cmd+K from the queue, the item frame and the decision log and lists the empty groups", async ({
  deskUrl, page,
}) => {
  for (const [query, key] of [
    ["", "Control+K"], [`?review=${controlReviewId}`, "Meta+K"], ["?screen=decisions", "Control+K"],
  ] as const) {
    await open(page, deskUrl, query)
    await page.keyboard.press(key)
    await expect(palette(page)).toBeVisible()
    await expect(group(page, "Rád vár").getByRole("option")).toHaveText([
      "Ár", "Szín", "Menü", "Lapozó nyíl a körhintán",
    ])
    await expect(group(page, "Ugrás").getByRole("option")).toHaveText(["Várakozók", "Döntések", "Beküldések"])
    await expect(group(page, "Tételek")).toHaveCount(0)
    await page.keyboard.press(key)
    await expect(palette(page)).toBeHidden()
  }
})

test("returns the Ár item and the Ár decision for ar and AR, each in its own group and nothing else", async ({
  deskUrl, page,
}) => {
  await open(page, deskUrl)
  await page.keyboard.press("Control+K")
  for (const text of ["ar", "AR"]) {
    await search(page).fill(text)
    await expect(group(page, "Tételek").getByRole("option")).toHaveCount(1)
    await expect(hit(group(page, "Tételek"), priceReviewId)).toHaveText("Ár")
    await expect(group(page, "Döntések").getByRole("option")).toHaveCount(1)
    await expect(hit(group(page, "Döntések"), priceDecisionId))
      .toHaveText(`${priceDecisionId} ${priceDecisionOption} Ár`)
    await expect(palette(page).getByRole("option")).toHaveCount(2)
  }
})

test("returns only the tagged item for mobil and shows Nincs találat. for text that is absent", async ({
  deskUrl, page,
}) => {
  await open(page, deskUrl)
  await page.keyboard.press("Control+K")
  await search(page).fill("mobil")
  await expect(palette(page).getByRole("option")).toHaveCount(1)
  await expect(hit(group(page, "Tételek"), mobileReviewId)).toHaveText("Menü")
  await expect(group(page, "Döntések")).toHaveCount(0)

  await page.setViewportSize({ width: 1400, height: 900 })
  await search(page).fill("nincs ilyen szöveg")
  await expect(palette(page).getByText("Nincs találat.")).toBeVisible()
  await expect(palette(page).getByRole("option")).toHaveCount(0)
  await shoot(page, "command-empty.png")
})

test("opens the exact item for an item hit and the Döntések list with the detail closed for a decision hit", async ({
  deskUrl, page,
}) => {
  await open(page, deskUrl)
  await searchFor(page, "ar")
  await hit(group(page, "Tételek"), priceReviewId).click()
  await expect(palette(page)).toBeHidden()
  await expect(screen(page)).toHaveAttribute("data-review-id", priceReviewId)

  await open(page, deskUrl, `?review=${controlReviewId}`)
  await searchFor(page, "ar")
  await hit(group(page, "Döntések"), priceDecisionId).click()
  await expect(palette(page)).toBeHidden()
  await expect(screen(page)).toHaveAttribute("data-screen", "decisions")
  await expect(page.getByRole("dialog", { name: "Döntés részletei" })).toHaveCount(0)
  const row = page.getByRole("row").filter({
    has: page.getByRole("button", { name: `${priceDecisionId} részletei`, exact: true }),
  })
  await expect(row.getByRole("cell").last()).toHaveText(priceDecisionNote)
})

for (const target of [
  { kind: "an item", from: priceReviewId, expected: { attribute: "data-review-id", value: priceReviewId } },
  { kind: "a decision", from: priceDecisionId, expected: { attribute: "data-screen", value: "decisions" } },
] as const) {
  test(`keeps a half-written mark behind the question for ${target.kind} hit: Maradok stays, Eldobom opens the result`, async ({
    deskUrl, page,
  }) => {
    await page.setViewportSize({ width: 1400, height: 900 })
    await open(page, deskUrl, `?review=${controlReviewId}`)
    await startDraft(page)
    await searchFor(page, "ar")
    await hit(palette(page), target.from).click()
    await expect(question(page)).toBeVisible()

    await question(page).getByRole("button", { name: "Maradok" }).click()
    await expect(question(page)).toBeHidden()
    await expect(palette(page)).toBeVisible()
    await expect(search(page)).toBeFocused()
    await expect(search(page)).toHaveValue("ar")
    await expect(note(page)).toHaveValue("Félkész jelölés")
    await expect(screen(page)).toHaveAttribute("data-review-id", controlReviewId)
    if (target.from === priceReviewId) await shoot(page, "palette-focus.png")

    await hit(palette(page), target.from).click()
    await question(page).getByRole("button", { name: "Eldobom" }).click()
    await expect(question(page)).toBeHidden()
    await expect(palette(page)).toBeHidden()
    await expect(screen(page)).toHaveAttribute(target.expected.attribute, target.expected.value)
  })
}

test("leaves the text and the screen as they are on Escape, and closes only the question on its Escape", async ({
  deskUrl, page,
}) => {
  await open(page, deskUrl, `?review=${controlReviewId}`)
  await startDraft(page)
  await searchFor(page, "ar")
  await page.keyboard.press("Escape")
  await expect(palette(page)).toBeVisible()
  await expect(search(page)).toHaveValue("ar")
  await expect(screen(page)).toHaveAttribute("data-review-id", controlReviewId)

  await hit(palette(page), priceReviewId).click()
  await expect(question(page).getByRole("button", { name: "Maradok" })).toBeFocused()
  await page.keyboard.press("Escape")
  await expect(question(page)).toBeHidden()
  await expect(palette(page)).toBeVisible()
  await expect(search(page)).toBeFocused()
  await expect(search(page)).toHaveValue("ar")
  await expect(note(page)).toHaveValue("Félkész jelölés")
  await expect(screen(page)).toHaveAttribute("data-review-id", controlReviewId)
})

test("shows the item and the decision of the nyíl search as the reference capture", async ({ deskUrl, page }) => {
  await open(page, deskUrl)
  await page.keyboard.press("j")
  await searchFor(page, "nyíl")
  await expect(hit(group(page, "Tételek"), arrowReviewId)).toHaveText("Lapozó nyíl a körhintán")
  await expect(hit(group(page, "Döntések"), "D-NYIL")).toBeVisible()
  await shoot(page, "command-results.png")
})
