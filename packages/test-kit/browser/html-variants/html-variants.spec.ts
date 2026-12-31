import { matches, rendered } from "@easter-review-desk/browser-harness/browser/rendered"
import { reviewsRoutes } from "@easter-review-desk/http-contract/reviews/group"
import { evidence, options } from "./config.ts"
import { mkdir } from "node:fs/promises"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import {
  expect,
  type Browser,
  type FrameLocator,
  type Locator,
  type Page,
} from "@playwright/test"
import { Schema } from "effect"
import { observeFrames, markNumbers } from "../frame-messages/instrumentation.ts"
import { provideCaptureHandshake } from "../frame-messages/capture-handshake.ts"
import { test } from "./fixture.ts"
import { CART_VARIANTS } from "./samples.ts"

declare global {
  interface Window {
    closePaintCheck?: Promise<{ dialogs: number; alerts: number }>
  }
}

const evidenceFolder = fileURLToPath(evidence)

// Chromium 159 halves the viewport of an out-of-process iframe at deviceScaleFactor 2.
test.use({
  viewport: options.viewport,
  deviceScaleFactor: options.deviceScaleFactor,
  colorScheme: options.colorScheme,
})

const decodeDecidedReview = Schema.decodeUnknownSync(
  Schema.Struct({
    id: Schema.String,
    status: Schema.Literal("decided"),
    decision: Schema.Struct({
      outcome: Schema.Literal("accepted"),
      optionId: Schema.optional(Schema.String),
      optionLabel: Schema.String,
    }),
  })
)

function variantCard(page: Page, label: string): Locator {
  return page.locator('[data-slot="card"]').filter({ hasText: label })
}

function dialog(page: Page): Locator {
  return page.locator('[data-slot="dialog-content"]')
}

async function waitForFrameReady(
  iframe: Locator, expectedUrl: string
): Promise<{ iframe: Locator; frame: FrameLocator }> {
  await expect(iframe).toBeVisible()
  await expect(iframe).toHaveAttribute("sandbox", "allow-scripts allow-same-site-none-cookies")
  await expect(iframe).toHaveAttribute("src", expectedUrl)
  const documentFrame = await (await iframe.elementHandle()).contentFrame()
  if (!documentFrame) throw new Error(`Missing frame for ${expectedUrl}`)
  await documentFrame.waitForURL(expectedUrl, { waitUntil: "load" })
  const frame = iframe.contentFrame()
  const body = frame.locator("body")
  await expect(body).toBeVisible()
  expect(await body.evaluate((element) => element.ownerDocument.readyState))
    .toBe("complete")
  return { iframe, frame }
}

async function requireBox(locator: Locator, label: string) {
  const box = await locator.boundingBox()
  if (!box) throw new Error(`Missing bounding box for ${label}`)
  return box
}

async function markIntersectsVisibleFrame(document: Locator, number: string) {
  return document.evaluate((element, label) => {
    const win = element.ownerDocument.defaultView
    const layer = win?.frameTrace?.layer
    const badge = Array.from(layer?.querySelectorAll("span") ?? []).find(
      (item) => item.textContent === label
    )
    const box = badge?.parentElement
    if (!win || !box) return false
    const rect = box.getBoundingClientRect()
    return (
      rect.right > 0 &&
      rect.bottom > 0 &&
      rect.left < win.innerWidth &&
      rect.top < win.innerHeight
    )
  }, number)
}

async function assertEnlargedClosesOnFirstPaint(
  page: Page,
  browser: Browser,
  triggerLabel: string,
  draftInput: Locator,
  typed: string
): Promise<void> {
  expect(page.context().browser()).not.toBe(browser)
  const nativeDialogs: string[] = []
  page.on("dialog", (nativeDialog) => {
    nativeDialogs.push(`${nativeDialog.type()}: ${nativeDialog.message()}`)
    void nativeDialog.dismiss().catch(() => undefined)
  })

  await draftInput.fill(typed)
  await page.getByRole("button", { name: triggerLabel }).click()
  const enlarged = dialog(page)
  await expect(enlarged).toBeVisible()

  const closeButton = enlarged.getByRole("button", { name: "Bezárás" })
  await closeButton.evaluate((button) => {
    window.closePaintCheck = new Promise<{ dialogs: number; alerts: number }>(
      (resolve) => {
        button.addEventListener(
          "click",
          () => {
            requestAnimationFrame(() => {
              resolve({
                dialogs: document.querySelectorAll(
                  '[data-slot="dialog-content"]'
                ).length,
                alerts: document.querySelectorAll('[role="alertdialog"]').length,
              })
            })
          },
          { once: true, capture: true }
        )
      }
    )
  })

  await closeButton.click()
  const firstPaint = await page.evaluate(() => {
    const check = window.closePaintCheck
    if (!check) throw new Error("Missing close paint check")
    return check
  })

  expect(nativeDialogs).toEqual([])
  expect(firstPaint).toEqual({ dialogs: 0, alerts: 0 })
  await expect(draftInput).toHaveValue(typed)
}

test.beforeAll(async () => {
  await mkdir(evidenceFolder, { recursive: true })
})

test("loads three distinct cart HTML bundles on cards with one Javasolt badge, read-only mark on card A, no card mark form, and distinct layouts", async ({
  page,
  fixture,
}) => {
  await observeFrames(page)
  await fixture.open()

  for (const variant of CART_VARIANTS) {
    const card = variantCard(page, variant.label)
    await expect(card).toBeVisible()
    await expect(card.locator('[data-slot="badge"]', { hasText: /^HTML-terv$/u })).toBeVisible()

    const recommendationBadge = card.locator('[data-slot="badge"]', {
      hasText: "Javasolt",
    })
    if (variant.recommended) {
      await expect(recommendationBadge).toHaveCount(1)
    } else {
      await expect(recommendationBadge).toHaveCount(0)
    }

    const iframe = card.locator(`iframe[title="${variant.label}"]`)
    const { frame } = await waitForFrameReady(iframe, fixture.bundleUrl(variant.id))
    const expectedUrl = fixture.bundleUrl(variant.id)
    await expect(iframe).toHaveAttribute("src", expectedUrl)
    expect(await rendered(frame.locator("body"), () =>
        frame
          .locator("body")
          .evaluate((element) => element.ownerDocument.location.href), matches(expectedUrl)))
      .toBe(expectedUrl)

    await expect(iframe).toHaveAttribute("tabindex", "-1")
    await expect(iframe).toHaveCSS("pointer-events", "none")
    await expect(frame.locator("body")).toHaveClass(new RegExp(variant.layout))
  }

  await expect(page.getByRole("button", { name: "Jelölés rajzolása" })).toHaveCount(0)
  await expect(page.getByRole("textbox", { name: /Mit látsz itt/ })).toHaveCount(0)

  const cardADoc = variantCard(page, CART_VARIANTS[0].label)
    .locator("iframe")
    .contentFrame()
    .locator("html")
  const cardBDoc = variantCard(page, CART_VARIANTS[1].label)
    .locator("iframe")
    .contentFrame()
    .locator("html")
  const cardCDoc = variantCard(page, CART_VARIANTS[2].label)
    .locator("iframe")
    .contentFrame()
    .locator("html")

  expect(await rendered(cardADoc, () => markNumbers(cardADoc), matches(["1"]))).toEqual(["1"])
  expect(await rendered(cardADoc, () => markIntersectsVisibleFrame(cardADoc, "1"), matches(true))).toBe(true)
  expect(await rendered(cardBDoc, () => markNumbers(cardBDoc), matches([]))).toEqual([])
  expect(await rendered(cardCDoc, () => markNumbers(cardCDoc), matches([]))).toEqual([])

  await page.screenshot({
    path: join(evidenceFolder, "html-variant-cards.png"),
    scale: options.screenshotScale,
  })

  // Verify the three layout positions (right, below, sticky) at wide frame width.
  await variantCard(page, CART_VARIANTS[0].label)
    .getByRole("button", { name: "Nagyítás" })
    .click()
  const enlarged = dialog(page)
  await expect(enlarged).toBeVisible()

  await enlarged.getByRole("button", { name: "768 px" }).click()
  const aEnlarged = await waitForFrameReady(enlarged.locator("iframe"), fixture.bundleUrl("a"))
  const aItems = await requireBox(aEnlarged.frame.locator(".cart-items"), "A items")
  const aSummary = await requireBox(aEnlarged.frame.locator("#summary"), "A summary")
  expect(aSummary.x).toBeGreaterThanOrEqual(aItems.x + aItems.width)

  await enlarged
    .getByRole("group", { name: "Változatok" })
    .getByRole("button", { name: CART_VARIANTS[1].label })
    .click()
  await enlarged.getByRole("button", { name: "768 px" }).click()
  const bEnlarged = await waitForFrameReady(enlarged.locator("iframe"), fixture.bundleUrl("b"))
  const bItems = await requireBox(bEnlarged.frame.locator(".cart-items"), "B items")
  const bSummary = await requireBox(bEnlarged.frame.locator("#summary"), "B summary")
  expect(bSummary.y).toBeGreaterThanOrEqual(bItems.y + bItems.height)
  await expect(bEnlarged.frame.locator("#summary")).not.toHaveCSS("position", "fixed")

  await enlarged
    .getByRole("group", { name: "Változatok" })
    .getByRole("button", { name: CART_VARIANTS[2].label })
    .click()
  await enlarged.getByRole("button", { name: "768 px" }).click()
  const cEnlarged = await waitForFrameReady(enlarged.locator("iframe"), fixture.bundleUrl("c"))
  await expect(cEnlarged.frame.locator("#summary")).toHaveCSS("position", "fixed")
  const cFrameHeight = await cEnlarged.frame
    .locator("html")
    .evaluate((el) => el.ownerDocument.defaultView?.innerHeight ?? 0)
  const cIframeBox = await requireBox(cEnlarged.iframe, "C iframe")
  const cSummaryBox = await requireBox(cEnlarged.frame.locator("#summary"), "C summary")
  expect(Math.abs(cSummaryBox.y + cSummaryBox.height - (cIframeBox.y + cFrameHeight))).toBeLessThanOrEqual(options.summaryTolerancePx)
})

test("opens enlarged B with width toggle and Ezt választom, shows read-only marks, and updates cart totals at 390 px", async ({
  page,
  fixture,
}) => {
  await observeFrames(page)
  await provideCaptureHandshake(page)
  await fixture.open()

  await page
    .getByRole("button", { name: `${CART_VARIANTS[1].label} nagyítása` })
    .click()
  const enlarged = dialog(page)
  await expect(enlarged).toBeVisible()
  await expect(enlarged.getByRole("heading", { name: CART_VARIANTS[1].label })).toBeVisible()

  const widthGroup = enlarged.getByRole("group", { name: "Nézet szélessége" })
  await expect(widthGroup).toBeVisible()
  expect(
    await widthGroup.locator('[data-slot="toggle-group-item"]').allTextContents()
  ).toEqual(["Illesztés", "390 px", "768 px", "1280 px"])
  await expect(
    widthGroup.getByRole("button", { name: "Illesztés" })
  ).toHaveAttribute("aria-pressed", "true")
  await expect(enlarged.getByRole("button", { name: "Ezt választom" })).toBeVisible()
  await expect(enlarged.getByRole("button", { name: "Bezárás" })).toBeVisible()

  const drawToggle = enlarged.getByRole("button", { name: "Jelölés rajzolása" })
  await drawToggle.click()
  await expect(drawToggle).toHaveAttribute("aria-pressed", "true")
  await expect(enlarged.locator("iframe")).toBeFocused()
  await drawToggle.click()
  await expect(drawToggle).toHaveAttribute("aria-pressed", "false")

  await drawToggle.click()
  await expect(drawToggle).toHaveAttribute("aria-pressed", "true")
  await widthGroup.getByRole("button", { name: "390 px" }).press("Escape")
  await expect(enlarged).toBeVisible()
  await expect(drawToggle).toHaveAttribute("aria-pressed", "false")
  await expect(drawToggle).toBeFocused()

  // Verify the initial enlarged B frame source and cart at 390 px before switching variants.
  const bEnlarged = await waitForFrameReady(enlarged.locator("iframe"), fixture.bundleUrl("b"))
  const expectedBUrl = fixture.bundleUrl("b")
  await expect(bEnlarged.iframe).toHaveAttribute("src", expectedBUrl)
  expect(await rendered(bEnlarged.frame.locator("body"), () =>
      bEnlarged.frame
        .locator("body")
        .evaluate((element) => element.ownerDocument.location.href), matches(expectedBUrl)))
    .toBe(expectedBUrl)
  await expect(bEnlarged.frame.locator("body")).toHaveClass(/summary-below/)
  await expect(
    enlarged.getByRole("region", { name: "Jelölések" })
  ).toContainText("Nincs jelölés")
  expect(await rendered(bEnlarged.frame.locator("html"), () => markNumbers(bEnlarged.frame.locator("html")), matches([])))
    .toEqual([])

  const width390 = widthGroup.getByRole("button", { name: "390 px" })
  await width390.click()
  await expect(width390).toHaveAttribute("aria-pressed", "true")
  await expect(bEnlarged.iframe).toHaveCSS("width", "390px")
  expect(await rendered(bEnlarged.frame.locator("html"), () =>
      bEnlarged.frame
        .locator("html")
        .evaluate((el) => el.ownerDocument.defaultView?.innerWidth ?? 0), matches(390)))
    .toBe(390)

  await page.screenshot({
    path: join(evidenceFolder, "html-variant-enlarged.png"),
    scale: options.screenshotScale,
  })

  await expect(bEnlarged.frame.locator("#row-mug [data-quantity]")).toHaveText("1")
  await expect(bEnlarged.frame.locator("#row-mug [data-row-total]")).toHaveText(
    "3 490 Ft"
  )
  await expect(bEnlarged.frame.locator("[data-total]")).toHaveText("17 970 Ft")

  await bEnlarged.frame
    .getByRole("button", { name: "Mennyiség növelése: Kerámia bögre" })
    .click()

  await expect(bEnlarged.frame.locator("#row-mug [data-quantity]")).toHaveText("2")
  await expect(bEnlarged.frame.locator("#row-mug [data-row-total]")).toHaveText(
    "6 980 Ft"
  )
  await expect(bEnlarged.frame.locator("[data-total]")).toHaveText("21 460 Ft")

  // Switch to A in the dialog after verifying B to confirm read-only mark display.
  await enlarged
    .getByRole("group", { name: "Változatok" })
    .getByRole("button", { name: CART_VARIANTS[0].label })
    .click()
  const aEnlarged = await waitForFrameReady(enlarged.locator("iframe"), fixture.bundleUrl("a"))
  await expect(aEnlarged.iframe).toHaveAttribute("src", fixture.bundleUrl("a"))
  expect(await rendered(aEnlarged.frame.locator("html"), () => markNumbers(aEnlarged.frame.locator("html")), matches(["1"])))
    .toEqual(["1"])
  await expect(
    enlarged
      .getByRole("region", { name: "Jelölések" })
      .getByRole("listitem")
      .filter({
        hasText: "Nézd meg az összesítő helyét a terméklista jobb oldalán.",
      })
  ).toBeVisible()
})

test("selects B into the shared draft with zero writes on Ezt választom, then records optionId b on the real decision panel", async ({
  page,
  fixture,
}) => {
  await fixture.open()

  await page
    .getByRole("button", { name: `${CART_VARIANTS[1].label} nagyítása` })
    .click()
  const enlarged = dialog(page)
  await expect(enlarged).toBeVisible()
  expect(fixture.writes).toEqual([])

  await enlarged.getByRole("button", { name: "Ezt választom" }).click()
  await expect(enlarged).toHaveCount(0)

  await expect(
    page.getByRole("button", { name: `${CART_VARIANTS[1].label}: Kiválasztva` })
  ).toBeVisible()
  await expect(
    page.getByRole("radio", { name: new RegExp(CART_VARIANTS[1].label) })
  ).toBeChecked()
  expect(fixture.writes).toEqual([])

  const decisionPath = reviewsRoutes.decide.replace(":reviewId", encodeURIComponent(fixture.reviewId))
  const decideResponse = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      new URL(response.url()).pathname === decisionPath
  )
  await page.getByRole("button", { name: "Elfogadom", exact: true }).click()
  const response = await decideResponse
  expect(response.status()).toBe(200)

  const readback = decodeDecidedReview(await fixture.readReview())
  expect(readback.status).toBe("decided")
  expect(readback.decision.outcome).toBe("accepted")
  expect(readback.decision.optionId).toBe("b")
  expect(readback.decision.optionLabel).toBe("Összesítő a sorok alatt")
  expect(fixture.writes).toEqual([`POST /api/reviews/${encodeURIComponent(fixture.reviewId)}/decisions`])

  // Reloading from the server snapshot confirms the decided state and option label in the UI.
  await fixture.open()
  await expect(page.getByRole("alert")).toContainText("Elfogadva")
  await expect(page.getByRole("alert")).toContainText("Összesítő a sorok alatt")
  await expect(
    page.getByRole("button", { name: `${CART_VARIANTS[1].label}: Ezt választom` })
  ).toBeDisabled()
  expect(fixture.writes).toEqual([`POST /api/reviews/${encodeURIComponent(fixture.reviewId)}/decisions`])
})

test.describe("isolated close checks", () => {
  test.use({ isolatedBrowser: true })

  test("closes the enlarged HTML dialog immediately over a half-written decision note without confirmation and preserves the text", async ({
    page,
    browser,
    fixture,
  }) => {
    await fixture.open()
    const note = page.getByRole("textbox", {
      name: "Megjegyzés vagy kért változtatás",
    })
    await assertEnlargedClosesOnFirstPaint(
      page,
      browser,
      `${CART_VARIANTS[1].label} nagyítása`,
      note,
      "Ez a döntési megjegyzés félig kész."
    )
  })

  test("closes the enlarged HTML dialog immediately over a half-written comment without confirmation and preserves the text", async ({
    page,
    browser,
    fixture,
  }) => {
    await fixture.open()
    await page.getByRole("tab", { name: /Megjegyzések/ }).click()
    const comment = page.getByRole("textbox", {
      name: "Új megjegyzés az egész tételhez",
    })
    await assertEnlargedClosesOnFirstPaint(
      page,
      browser,
      `${CART_VARIANTS[1].label} nagyítása`,
      comment,
      "Ez a hozzászólás félig kész."
    )
  })
})

test("opens the enlarged variant bundle in a new tab at the HTML origin and rejects invalid entry URLs", async ({
  page,
  context,
  fixture,
}) => {
  await fixture.open()
  await page
    .getByRole("button", { name: `${CART_VARIANTS[1].label} nagyítása` })
    .click()
  const enlarged = dialog(page)
  const openTab = enlarged.getByRole("button", {
    name: `${CART_VARIANTS[1].label} megnyitása új fülön`,
  })
  const [popup] = await Promise.all([
    context.waitForEvent("page"),
    openTab.click(),
  ])
  await popup.waitForLoadState("domcontentloaded")
  expect(popup.url()).toBe(fixture.bundleUrl("b"))
  await popup.close()
  await expect(enlarged).toBeVisible()

  await fixture.open({ entry: "invalid" })
  const cardA = variantCard(page, CART_VARIANTS[0].label)
  await expect(
    cardA.getByText("A HTML csomag belépési oldala nem érhető el")
  ).toBeVisible()
  await cardA.getByRole("button", { name: "Nagyítás" }).click()
  await expect(
    dialog(page).getByText("A HTML csomag belépési oldala nem érhető el")
  ).toBeVisible()
  await expect(
    dialog(page).getByRole("button", {
      name: `${CART_VARIANTS[0].label} megnyitása új fülön`,
    })
  ).toBeDisabled()
})
