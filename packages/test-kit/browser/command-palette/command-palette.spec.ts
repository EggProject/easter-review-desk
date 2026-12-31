import { config as defaults } from "@easter-review-desk/browser-harness/config"
import { screenshotAnimations } from "../../playwright.config.ts"
import { evidenceUrl, suite } from "./config.ts"
import { mkdir } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { expect, type Locator, type Page } from "@playwright/test"
import { test as base } from "@easter-review-desk/browser-harness/browser/pinned-theme"
import { Schema } from "effect"
import { startService } from "@easter-review-desk/browser-harness/browser-harness"
import {
  arrowReviewId, controlReviewId, mobileReviewId, priceDecisionId, priceDecisionNote, priceDecisionOption,
  priceReviewId,
} from "./snapshot.ts"

const decodeLine = Schema.decodeUnknownSync(Schema.Struct({ url: Schema.String }))
const evidence = evidenceUrl(suite.paletteEvidence)
const sidebarEvidence = evidenceUrl(suite.sidebarEvidence)

const withPage = base.extend({
  page: async ({ page }, use) => {
    await page.emulateMedia({ colorScheme: defaults.rendering.colorScheme })
    await use(page)
  },
})

async function deskUrl({}: object, use: (url: string) => Promise<void>): Promise<void> {
  const service = await startService("packages/test-kit/browser/command-palette/serve.ts")
  try {
    await use(decodeLine(service.line).url)
  } finally {
    await service.stop()
  }
}

const test = suite.scope === "worker"
  ? withPage.extend<object, { deskUrl: string }>({ deskUrl: [deskUrl, { scope: suite.scope }] })
  : withPage.extend<{ deskUrl: string }>({ deskUrl: [deskUrl, { scope: suite.scope }] })

const palette = (page: Page) => page.getByRole("dialog", { name: "Keresés" })
const search = (page: Page) => palette(page).getByPlaceholder("Keresés...")
const group = (page: Page, name: string) => palette(page).getByRole("group", { name, exact: true })
const question = (page: Page) => page.getByRole("alertdialog", { name: "Eldobod a félkész megjegyzést?" })
const note = (page: Page) => page.locator("#mark-note-input")
const screen = (page: Page) => page.getByTestId("fixture-screen")
const hit = (scope: Locator, value: string) => scope.locator(`[cmdk-item][data-value="${value}"]`)
const menuItem = (page: Page, name: string) =>
  page.locator('[data-slot="sidebar"]').getByRole("button", { name, exact: true })
const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true })
const issueFilter = (page: Page) => page.locator('[data-sidebar="menu-button"]').filter({ hasText: "SHOP-101" }).first()
const issueChip = (page: Page) => page.locator('[data-slot="badge"]').filter({
  has: page.getByRole("button", { name: "Issue-szűrő törlése", exact: true }),
})

async function expectQuestion(page: Page) {
  await expect(question(page)).toBeVisible()
  await expect(question(page).getByText("Eldobod a félkész megjegyzést?", { exact: true })).toBeVisible()
  await expect(question(page).getByText("A beírt megjegyzés és a jelölés nem mentődik.", { exact: true })).toBeVisible()
  await expect(question(page).getByRole("button", { name: "Maradok", exact: true })).toBeVisible()
  await expect(question(page).getByRole("button", { name: "Eldobom", exact: true })).toBeVisible()
}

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

async function shoot(page: Page, name: string, folder = evidence) {
  await mkdir(folder, { recursive: true })
  await page.screenshot({ path: fileURLToPath(new URL(name, folder)), animations: screenshotAnimations })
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

  await page.setViewportSize({ width: defaults.scenarios.desktopWidth, height: defaults.scenarios.desktopHeight })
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
    await page.setViewportSize({ width: defaults.scenarios.desktopWidth, height: defaults.scenarios.desktopHeight })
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

for (const target of [
  { label: "Várakozók", screen: "inbox" },
  { label: "Döntések", screen: "decisions" },
  { label: "Beküldések", screen: "submissions" },
] as const) {
  test(`keeps a half-written mark behind the question for the sidebar ${target.label} item: Maradok stays, Eldobom switches screen`, async ({
    deskUrl, page,
  }) => {
    await page.setViewportSize({ width: defaults.scenarios.desktopWidth, height: defaults.scenarios.desktopHeight })
    await open(page, deskUrl, `?review=${controlReviewId}`)
    await startDraft(page)
    const item = menuItem(page, target.label)
    await item.click()
    await expectQuestion(page)
    if (target.screen === "decisions") await shoot(page, "sidebar-leave.png", sidebarEvidence)

    await question(page).getByRole("button", { name: "Maradok" }).click()
    await expect(question(page)).toBeHidden()
    await expect(screen(page)).toHaveAttribute("data-screen", "review")
    await expect(screen(page)).toHaveAttribute("data-review-id", controlReviewId)
    await expect(note(page)).toHaveValue("Félkész jelölés")
    await expect(item).toBeFocused()

    await item.click()
    await expectQuestion(page)
    await question(page).getByRole("button", { name: "Eldobom" }).click()
    await expect(question(page)).toBeHidden()
    await expect(screen(page)).toHaveAttribute("data-screen", target.screen)
    await expect(region(page, target.label)).toBeVisible()
  })
}

test("keeps the sidebar issue filter behind the question and changes it only on Eldobom", async ({
  deskUrl, page,
}) => {
  await page.setViewportSize({ width: defaults.scenarios.desktopWidth, height: defaults.scenarios.desktopHeight })
  await open(page, deskUrl, `?review=${controlReviewId}`)
  await startDraft(page)
  const issue = issueFilter(page)
  await issue.click()
  await expectQuestion(page)
  await expect(issue).not.toHaveAttribute("data-active")

  await question(page).getByRole("button", { name: "Maradok" }).click()
  await expect(question(page)).toBeHidden()
  await expect(screen(page)).toHaveAttribute("data-screen", "review")
  await expect(screen(page)).toHaveAttribute("data-review-id", controlReviewId)
  await expect(note(page)).toHaveValue("Félkész jelölés")
  await expect(issue).toBeFocused()
  await expect(issue).not.toHaveAttribute("data-active")

  await issue.click()
  await expectQuestion(page)
  await expect(issue).not.toHaveAttribute("data-active")
  await question(page).getByRole("button", { name: "Eldobom" }).click()
  await expect(question(page)).toBeHidden()
  await expect(screen(page)).toHaveAttribute("data-screen", "inbox")
  await expect(issueChip(page)).toHaveText("SHOP-101")
  await expect(issue).toHaveAttribute("data-active")
})

test("switches sidebar menu items and the issue filter without a question when no draft is open", async ({
  deskUrl, page,
}) => {
  await page.setViewportSize({ width: defaults.scenarios.desktopWidth, height: defaults.scenarios.desktopHeight })
  for (const [label, target] of [
    ["Döntések", "decisions"],
    ["Beküldések", "submissions"],
    ["Várakozók", "inbox"],
  ] as const) {
    await open(page, deskUrl, `?review=${controlReviewId}`)
    await menuItem(page, label).click()
    await expect(screen(page)).toHaveAttribute("data-screen", target)
    await expect(region(page, label)).toBeVisible()
    await expect(question(page)).toHaveCount(0)
  }

  await open(page, deskUrl, `?review=${controlReviewId}`)
  await issueFilter(page).click()
  await expect(screen(page)).toHaveAttribute("data-screen", "inbox")
  await expect(issueChip(page)).toHaveText("SHOP-101")
  await expect(question(page)).toHaveCount(0)
})
