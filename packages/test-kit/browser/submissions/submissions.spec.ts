import { authenticate } from "@easter-review-desk/browser-harness/browser/login"
import { submissionsRoutes } from "@easter-review-desk/http-contract/submissions/group"
import { SubmitRequest } from "@easter-review-desk/http-contract/submissions/requests"
import { startProductionDesk } from "../live-page-submit/service.ts"
import { assignmentUrl } from "./assignment.ts"
import { suite, viewport, evidenceUrl } from "./config.ts"
import { createHash } from "node:crypto"
import { expect, type Locator, type Page } from "@playwright/test"
import { Schema } from "effect"
import { Submission } from "@easter-review-desk/domain-schemas/submission"
import { evidence, test } from "./fixture.ts"

const decodeSubmission = Schema.decodeUnknownSync(Submission)

test.use({ viewport, colorScheme: suite.colorScheme })

function screen(page: Page) {
  const unassigned = page.getByRole("region", { name: "Nem hozzárendelt", exact: true })
  const assigned = page.getByRole("region", { name: "Hozzárendelt", exact: true })
  const dialog = page.getByRole("dialog", { name: "Mihez tartozik?" })
  const menu = page.getByRole("button", { name: "Beküldések", exact: true })
  return {
    unassigned,
    assigned,
    menu,
    dialog,
    counter: menu.locator("..").locator('[data-slot="sidebar-menu-badge"]'),
    save: dialog.getByRole("button", { name: "Hozzárendelés", exact: true }),
    cancel: dialog.getByRole("button", { name: "Mégse" }),
    choose: async (label: string, value: string) => {
      await dialog.getByRole("combobox", { name: label }).click()
      const option = page.getByRole("option", { name: value, exact: true })
      await expect(option).toHaveText(value)
      await option.click()
    },
  }
}

function card(group: Locator, title: string) {
  return group.locator('[data-slot="card"]').filter({
    has: group.page().getByText(title, { exact: true }),
  })
}

function assign(group: Locator, title: string) {
  return group.getByRole("button", { name: `Hozzárendelés: ${title}`, exact: true })
}

function targets(submission: Locator) {
  return submission.locator('[data-slot="badge"]')
}

function selected(combobox: Locator) {
  return combobox.locator('[data-slot="select-value"]')
}

test("shows three cards and assigns the cart and checkout with exact focus and persistent targets", async ({ page, submissions }) => {
  const ui = screen(page)
  await expect(ui.unassigned.locator('[data-slot="card"]')).toHaveCount(3)
  await expect(ui.counter).toHaveText("3")
  const cart = card(ui.unassigned, "Kosár")
  await expect(cart.getByText("Kosár", { exact: true })).toBeVisible()
  await expect(cart.getByText("https://shop.example/kosar", { exact: true })).toBeVisible()
  await expect(cart.getByText(`Beküldve: ${String(suite.ageMinutes)} perce`, { exact: true })).toBeVisible()
  await expect(cart.getByText("A termék ára nehezen olvasható.", { exact: true })).toBeVisible()
  await expect(cart.getByRole("img", { name: "Kosár, 1. jelölés képe" })).toHaveJSProperty("naturalWidth", 390)
  await expect(cart.locator('figure [aria-hidden="true"]')).toBeVisible()
  await expect(ui.assigned.getByRole("heading")).toBeInViewport()
  await evidence(evidenceUrl, page, "submissions-groups")

  const opener = assign(ui.unassigned, "Kosár")
  await opener.click()
  await expect(selected(ui.dialog.getByRole("combobox", { name: "Munkamenet" }))).toHaveText("Nincs megadva")
  await expect(selected(ui.dialog.getByRole("combobox", { name: "Issue" }))).toHaveText("Nincs megadva")
  await expect(ui.dialog.locator("[data-placeholder]")).toHaveCount(0)
  await expect(ui.save).toBeDisabled()
  await evidence(evidenceUrl, page, "submissions-dialog")
  await ui.cancel.click()
  await expect(opener).toBeFocused()

  await opener.click()
  await ui.choose("Issue", "SHOP-101")
  await ui.save.click()
  await expect(ui.assigned.getByRole("heading", { name: "Hozzárendelt (2)", exact: true })).toBeFocused()
  await expect(ui.counter).toHaveText("2")
  await expect(targets(card(ui.assigned, "Kosár"))).toHaveText(["SHOP-101"])

  await assign(ui.unassigned, "Pénztár").click()
  await ui.choose("Munkamenet", "s-w27")
  await ui.save.click()
  await expect(ui.assigned.getByRole("heading", { name: "Hozzárendelt (3)", exact: true })).toBeFocused()
  await expect(ui.counter).toHaveText("1")
  await expect(targets(card(ui.assigned, "Pénztár"))).toHaveText(["s-w27"])
  await expect(ui.assigned.getByRole("button", { name: /^Hozzárendelés/ })).toHaveCount(0)
  await expect(card(ui.assigned, "Kosár").getByRole("img")).toBeInViewport()
  await expect(card(ui.assigned, "Pénztár").getByRole("img")).toBeInViewport()
  await evidence(evidenceUrl, page, "submissions-assigned")

  await page.reload()
  await expect(ui.counter).toHaveText("1")
  const savedCart = card(ui.assigned, "Kosár")
  const savedCheckout = card(ui.assigned, "Pénztár")
  await expect(targets(savedCart)).toHaveText(["SHOP-101"])
  await expect(targets(savedCheckout)).toHaveText(["s-w27"])
  await expect(savedCart.locator("figcaption")).toHaveText("A termék ára nehezen olvasható.")
  await expect(savedCheckout.locator("figcaption")).toHaveText(submissions.checkoutNote)
})

// The PATCH body the dialog sent and the targets the server stored and answered with.
async function saveTargets(page: Page, save: Locator) {
  const answered = page.waitForResponse((response) => response.url().endsWith("/assignment") && response.request().method() === "PATCH")
  await save.click()
  const response = await answered
  expect(response.status()).toBe(200)
  const { sessionId, issueKey } = decodeSubmission(await response.json())
  const sent: unknown = response.request().postDataJSON()
  return { sent, stored: { sessionId, issueKey } }
}

test("shows Nincs megadva as a chosen value, blocks saving two empty targets and stores exactly the chosen ones", async ({ page, request, submissions }) => {
  const ui = screen(page)
  const session = ui.dialog.getByRole("combobox", { name: "Munkamenet" })
  const issue = ui.dialog.getByRole("combobox", { name: "Issue" })
  const empty = async () => {
    await expect(selected(session)).toHaveText("Nincs megadva")
    await expect(selected(issue)).toHaveText("Nincs megadva")
    await expect(session).not.toHaveAttribute("data-placeholder")
    await expect(issue).not.toHaveAttribute("data-placeholder")
    await expect(ui.save).toBeDisabled()
  }

  await assign(ui.unassigned, "Kosár").click()
  await empty()
  await ui.choose("Issue", "SHOP-101")
  await expect(ui.save).toBeEnabled()
  const chosenColor = await selected(issue).evaluate((element) => getComputedStyle(element).color)
  await expect(selected(session)).toHaveCSS("color", chosenColor)
  await ui.choose("Issue", "Nincs megadva")
  await empty()
  await expect(selected(issue)).toHaveCSS("color", chosenColor)
  await ui.choose("Munkamenet", "s-w27")
  await expect(ui.save).toBeEnabled()
  await ui.choose("Munkamenet", "Nincs megadva")
  await empty()
  await expect(selected(session)).toHaveCSS("color", chosenColor)

  await ui.choose("Issue", "SHOP-101")
  expect(await saveTargets(page, ui.save)).toStrictEqual({
    sent: { issueKey: "SHOP-101" }, stored: { sessionId: undefined, issueKey: "SHOP-101" },
  })
  await expect(targets(card(ui.assigned, "Kosár"))).toHaveText(["SHOP-101"])

  await assign(ui.unassigned, "Pénztár").click()
  await empty()
  await ui.choose("Munkamenet", "s-w27")
  expect(await saveTargets(page, ui.save)).toStrictEqual({
    sent: { sessionId: "s-w27" }, stored: { sessionId: "s-w27", issueKey: undefined },
  })
  await expect(targets(card(ui.assigned, "Pénztár"))).toHaveText(["s-w27"])

  await page.reload()
  await expect(targets(card(ui.assigned, "Kosár"))).toHaveText(["SHOP-101"])
  await expect(targets(card(ui.assigned, "Pénztár"))).toHaveText(["s-w27"])

  // A session and an issue really named "none" are targets like any other. The choices come from the loaded snapshot.
  const checkout = assignmentUrl(submissions.url, submissions.checkout.id)
  expect((await request.patch(checkout, { data: { sessionId: "none", issueKey: "none" } })).status()).toBe(200)
  await page.reload()
  await expect(targets(card(ui.assigned, "Pénztár"))).toHaveText(["none", "none"])
  await assign(ui.unassigned, "Összesítés").click()
  await empty()
  await ui.choose("Munkamenet", "none")
  await ui.choose("Issue", "none")
  await expect(session).not.toHaveAttribute("data-placeholder")
  await expect(issue).not.toHaveAttribute("data-placeholder")
  await expect(ui.save).toBeEnabled()
  expect(await saveTargets(page, ui.save)).toStrictEqual({
    sent: { sessionId: "none", issueKey: "none" }, stored: { sessionId: "none", issueKey: "none" },
  })
  await page.reload()
  await expect(targets(card(ui.assigned, "Összesítés"))).toHaveText(["none", "none"])
  await expect(targets(card(ui.assigned, "Kosár"))).toHaveText(["SHOP-101"])
  await expect(ui.unassigned.locator('[data-slot="card"]')).toHaveCount(0)
})

test.describe("two captures", () => {
  test.use({ bothPictures: true })

  test("stores both selected targets and renders each original crop, frame and note after reload", async ({ page, request, submissions }) => {
    const ui = screen(page)
    await assign(ui.unassigned, "Kosár").click()
    await ui.choose("Issue", "SHOP-101")
    await ui.choose("Munkamenet", "s-w27")
    await ui.save.click()
    await expect(targets(card(ui.assigned, "Kosár"))).toHaveText(["s-w27", "SHOP-101"])
    await page.reload()
    const savedCard = card(ui.assigned, "Kosár")
    await expect(targets(savedCard)).toHaveText(["s-w27", "SHOP-101"])
    const figures = savedCard.locator("figure")
    expect(new Set(submissions.marks.map(({ picture }) => `${String(picture.width)}x${String(picture.height)}`)).size).toBe(2)
    await expect(figures).toHaveCount(2)
    for (const [index, { picture, note }] of submissions.marks.entries()) {
      const figure = figures.nth(index)
      const image = figure.getByRole("img")
      const frame = figure.locator('[aria-hidden="true"]')
      await expect(figure.locator("figcaption")).toBeVisible()
      await expect(figure.locator("figcaption")).toHaveText(note)
      await expect(image).toBeVisible()
      await expect(image).toHaveJSProperty("naturalWidth", picture.width)
      await expect(image).toHaveJSProperty("naturalHeight", picture.height)
      await expect(frame).toBeVisible()
      await expect(frame).toHaveCSS("border-top-width", "2px")
      const shot = await image.boundingBox()
      const mark = await frame.boundingBox()
      if (!shot || !mark) throw new Error("Missing image or mark bounds")
      expect(Math.abs(mark.x - shot.x - shot.width * picture.x)).toBeLessThan(suite.maxErrorPx)
      expect(Math.abs(mark.y - shot.y - shot.height * picture.y)).toBeLessThan(suite.maxErrorPx)
      expect(Math.abs(mark.width - shot.width * picture.w)).toBeLessThan(suite.maxErrorPx)
      expect(Math.abs(mark.height - shot.height * picture.h)).toBeLessThan(suite.maxErrorPx)
      const source = await image.evaluate((img) => img instanceof HTMLImageElement ? img.currentSrc : "")
      const original = Buffer.from(picture.src.split(",")[1] ?? "", "base64")
      const stored = await request.get(source)
      expect(stored.status()).toBe(200)
      expect(createHash("sha256").update(await stored.body()).digest("hex"))
        .toBe(createHash("sha256").update(original).digest("hex"))
    }
  })
})

test("locks pending controls and retains choices with one Hungarian toast for a missing submission", async ({ page, submissions }) => {
  const ui = screen(page)
  const assignment = assignmentUrl(submissions.url, submissions.cart.id)
  const started = Promise.withResolvers<undefined>()
  const release = Promise.withResolvers<undefined>()
  await page.route(assignment, async (route) => {
    started.resolve(undefined)
    await release.promise
    const response = await route.fetch({ url: assignmentUrl(submissions.url, "missing") })
    expect(response.status()).toBe(404)
    await route.fulfill({ response })
  }, { times: 1 })

  await assign(ui.unassigned, "Kosár").click()
  await ui.choose("Issue", "SHOP-101")
  await ui.choose("Munkamenet", "s-w27")
  const issue = ui.dialog.getByRole("combobox", { name: "Issue" })
  const session = ui.dialog.getByRole("combobox", { name: "Munkamenet" })
  const errors = page.locator('[data-slot="toast"][data-type="error"]')
  try {
    await ui.save.click()
    await started.promise
    await expect(issue).toBeDisabled()
    await expect(session).toBeDisabled()
    await expect(ui.cancel).toBeDisabled()
    await expect(ui.save).toBeDisabled()
  } finally {
    release.resolve(undefined)
  }
  await expect(errors).toHaveCount(1)
  await expect(errors).toContainText("A beküldés nem található.")
  await expect(ui.save).toBeEnabled()
  await expect(selected(issue)).toHaveText("SHOP-101")
  await expect(selected(session)).toHaveText("s-w27")
  await expect(ui.dialog).toBeVisible()
  await ui.cancel.click()
  await expect(card(ui.unassigned, "Kosár")).toBeVisible()
})

test("shows live target changes and saves the open dialog after another assignment", async ({ page, request, submissions }) => {
  const ui = screen(page)
  const assignment = assignmentUrl(submissions.url, submissions.cart.id)
  const navigations: string[] = []
  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame()) navigations.push(frame.url())
  })
  const checkoutAssignment = assignmentUrl(submissions.url, submissions.checkout.id)
  const checkoutTargets = targets(card(ui.assigned, "Pénztár"))
  expect((await request.patch(checkoutAssignment, { data: { issueKey: "SHOP-101" } })).status()).toBe(200)
  await expect(checkoutTargets).toHaveText(["SHOP-101"])
  expect((await request.patch(checkoutAssignment, { data: { issueKey: "Update the checkout" } })).status()).toBe(200)
  await expect(checkoutTargets).toHaveText(["Update the checkout"])

  await assign(ui.unassigned, "Kosár").click()
  await ui.choose("Issue", "SHOP-101")
  await ui.choose("Munkamenet", "s-w27")
  const raced = await request.patch(assignment, { data: { issueKey: "Check the cart" } })
  expect(raced.status()).toBe(200)
  await expect(ui.dialog).toBeVisible()
  const saved = page.waitForResponse((response) => response.url() === assignment && response.request().method() === "PATCH")
  await ui.save.click()
  expect((await saved).status()).toBe(200)
  await expect(ui.dialog).toHaveCount(0)
  await expect(targets(card(ui.assigned, "Kosár"))).toHaveText(["s-w27", "SHOP-101"])
  await expect(page.locator('[data-slot="toast"][data-type="error"]')).toHaveCount(0)
  expect(navigations).toStrictEqual([])
})

test("keeps both choices and shows one Hungarian toast after an HTTP 500", async ({ page, submissions }) => {
  const ui = screen(page)
  const assignment = assignmentUrl(submissions.url, submissions.cart.id)
  await page.route(assignment, (route) => route.fulfill({
    status: 500,
    json: { message: "Internal server error" },
  }), { times: 1 })

  await assign(ui.unassigned, "Kosár").click()
  await ui.choose("Issue", "SHOP-101")
  await ui.choose("Munkamenet", "s-w27")
  const errors = page.locator('[data-slot="toast"][data-type="error"]')
  await expect(errors).toHaveCount(0)
  await ui.save.click()
  await expect(ui.save).toBeEnabled()
  await expect(errors).toHaveText(["A hozzárendelés nem mentődött."])
  await expect(selected(ui.dialog.getByRole("combobox", { name: "Issue" }))).toHaveText("SHOP-101")
  await expect(selected(ui.dialog.getByRole("combobox", { name: "Munkamenet" }))).toHaveText("s-w27")
})

test("publishes only submissions whose selected targets are available to the extension", async ({ page }) => {
  const desk = await startProductionDesk()
  try {
    await authenticate(page.context(), desk.url)
    await page.goto(desk.url)
    const { menu, assigned, unassigned } = screen(page)
    await menu.click()
    const sample = Schema.decodeUnknownSync(SubmitRequest)(desk.sample)
    const result = await page.evaluate(async ({ path, sample }) => {
      const created = await fetch("/api/auth/api-key/create", {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "Browser" }),
      })
      const credentials: unknown = await created.json()
      if (!created.ok || !credentials || typeof credentials !== "object" || !("key" in credentials) ||
        typeof credentials.key !== "string") throw new Error("Missing browser key")
      const headers = { "content-type": "application/json", "x-api-key": credentials.key }
      const submit = async (pageTitle: string, targets: { issueKey?: string; sessionId?: string }) => {
        const response = await fetch(path, {
          method: "POST", credentials: "omit", headers, body: JSON.stringify({ ...sample, ...targets, pageTitle }),
        })
        return response.status
      }
      return [
        await submit("Unknown", { issueKey: "outside" }),
        await submit("Mixed", { sessionId: "s-w27", issueKey: "outside" }),
        await submit("Empty", { sessionId: "" }),
        await submit("Cart", { sessionId: "s-w27", issueKey: "kosár árfelirat javítása" }),
        await submit("Unassigned", {}),
      ]
    }, { path: submissionsRoutes.submit + "/", sample })
    expect(result).toStrictEqual([403, 403, 400, 200, 200])
    const check = async () => {
      await expect(card(assigned, "Cart")).toHaveCount(1)
      await expect(targets(card(assigned, "Cart"))).toHaveText(["s-w27", "kosár árfelirat javítása"])
      await expect(card(unassigned, "Unassigned")).toHaveCount(1)
      for (const group of [assigned, unassigned]) await expect(group.locator('[data-slot="card"]')).toHaveCount(1)
    }
    await check()
    await page.reload()
    await menu.click()
    await check()
  } finally {
    await desk.stop()
  }
})
