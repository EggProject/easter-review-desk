import { reviewsRoutes } from "@easter-review-desk/contract/http/reviews/group"
import { evidence as folder, options } from "./config.ts"
import { fileURLToPath } from "node:url"
import { expect, type FrameLocator, type Page, type Response } from "@playwright/test"
import { expectStoredReview, openDesk, openTab, test } from "./desk.ts"

test.use({ viewport: options.viewport, deviceScaleFactor: options.deviceScaleFactor })

const evidence = (name: string) =>
  fileURLToPath(new URL(`${name}.png`, folder))

async function expectSandboxHeader(view: string, url: string, response: Response) {
  const headers = await response.allHeaders()
  console.log(`${view} ${response.url()} ${String(response.status())} ${JSON.stringify(headers)}`)
  expect(response.status(), view).toBe(200)
  expect(response.url(), view).toBe(url)
  expect(headers["content-security-policy"], view).toBe("sandbox allow-scripts allow-same-site-none-cookies")
  expect(headers["content-type"], view).toMatch(/^text\/html\b/)
}

async function expectCart(view: string, document: FrameLocator | Page) {
  await expect(document.getByRole("heading", { name: "Cart", exact: true }), view).toBeVisible()
  await expect(document.locator("header"), `${view} local style.css`).toHaveCSS("background-color", "rgb(13, 148, 136)")
  const image = document.getByRole("img", { name: "Fabric swatch" })
  await expect(image, `${view} local image`).toHaveJSProperty("naturalWidth", 390)
  await document.getByRole("button", { name: "Add one" }).click()
  await expect(document.locator("[data-quantity]"), `${view} local app.js handles clicks`).toHaveText("2")
}

test("frame and new tab load sandboxed ZIP documents, assets and relative navigation", async ({ page, fixture, browser }) => {
  console.log(`Chrome ${browser.version()}, viewport ${String(options.viewport.width)}x${String(options.viewport.height)} CSS pixels, device pixel ratio ${String(options.deviceScaleFactor)}`)
  expect(new URL(fixture.entry).origin).not.toBe(new URL(fixture.desk).origin)
  const { frame, response } = await openDesk(page, fixture)
  await expectSandboxHeader("Frame entry", fixture.entry, response)
  await expectCart("Frame", frame)
  await page.screenshot({ path: evidence("sandbox-frame") })

  const { tab, response: tabResponse } = await openTab(page, fixture.entry)
  await expectSandboxHeader("Tab entry", fixture.entry, tabResponse)
  await expectCart("Tab", tab)
  await tab.screenshot({ path: evidence("isolated-tab") })

  const second = new URL("details/second.html", fixture.entry).href
  for (const [view, host, document] of [["Frame", page, frame], ["Tab", tab, tab]] as const) {
    const response = host.waitForResponse(second)
    await document.getByRole("link", { name: "Delivery details" }).click()
    await expectSandboxHeader(`${view} relative navigation`, second, await response)
    await expect(document.getByRole("heading", { name: "Delivery details" }), view).toBeVisible()
    const mode = await document.locator("html").evaluate((element) => element.ownerDocument.compatMode)
    expect(mode, `${view} second document with a leading comment containing >`).toBe("CSS1Compat")
    await expect(document.locator("header"), `${view} stylesheet via parent relative path`)
      .toHaveCSS("background-color", "rgb(13, 148, 136)")
    await expect(document.locator("html"), `${view} second-document bootstrap`)
      .toHaveAttribute("data-annotation-layers", view === "Frame" ? "1" : "0")
    console.log(`${view} relative link reached Delivery details`)
    if (view === "Tab") await tab.screenshot({ path: evidence("second-document") })
  }
})

test("sandboxed iframe and new tab cannot read Desk data or change the seeded review", async ({ page, fixture }) => {
  const before = await expectStoredReview(page, fixture)
  const decision = new URL(reviewsRoutes.decide.replace(":reviewId", encodeURIComponent(fixture.targetId)), fixture.desk).href
  const waitForDecision = () => page.context().waitForEvent("response", {
    predicate: (response) => response.url() === decision && response.request().method() === "POST",
  })
  const expectIsolated = async (view: string, document: FrameLocator | Page, response: Response) => {
    const html = document.locator("html")
    await expect(html, `${view} opaque document origin`).toHaveAttribute("data-document-origin", "null")
    await expect(html, `${view} readable Desk bytes`).toHaveAttribute("data-readable-bytes", "0")
    await expect(html, `${view} simple decision response`).toHaveAttribute("data-simple-response", "opaque")
    await expect(html, `${view} simple decision accepted`).toHaveAttribute("data-simple-accepted", "false")
    await expect(html, `${view} JSON decision accepted`).toHaveAttribute("data-json-accepted", "false")
    expect(response.status(), `${view} Desk response to simple decision attempt`).toBe(415)
    expect(await expectStoredReview(page, fixture), `${view} exact persisted state`).toEqual(before)
    console.log(`${view}: zero readable Desk bytes, decision POST returned ${String(response.status())}, persisted review unchanged`)
  }

  const frameDecision = waitForDecision()
  const { frame } = await openDesk(page, fixture)
  await expectIsolated("Frame", frame, await frameDecision)

  const tabDecision = waitForDecision()
  const { tab } = await openTab(page, fixture.entry)
  await expectIsolated("Tab", tab, await tabDecision)
})

test("quoted doctype identifiers keep the bootstrap before submitted code and bogus comments keep standards mode", async ({ page, fixture }) => {
  const quoted = new URL("details/quoted-system.html", fixture.entry).href
  const bogus = new URL("details/bogus-comment.html", fixture.entry).href
  const quotedResponse = page.waitForResponse(quoted)
  const bogusResponse = page.waitForResponse(bogus)
  await page.setContent(`<!doctype html>
<html lang="en"><title>Doctype fixtures</title>
<iframe title="Quoted system preview" sandbox="allow-scripts allow-same-site-none-cookies" src="${quoted}"></iframe>
<iframe title="Bogus comment preview" sandbox="allow-scripts allow-same-site-none-cookies" src="${bogus}"></iframe></html>`)
  await expectSandboxHeader("Quoted SYSTEM frame", quoted, await quotedResponse)
  await expectSandboxHeader("Bogus comment frame", bogus, await bogusResponse)

  const quotedFrame = page.frameLocator('[title="Quoted system preview"]')
  await expect(quotedFrame.getByRole("heading", { name: "Quoted system" })).toBeVisible()
  const quotedHtml = quotedFrame.locator("html")
  await expect(quotedHtml, "Bootstrap annotation layer present when submitted code ran").toHaveAttribute("data-early-layers", "1")
  await expect(quotedHtml, "Bootstrap element removed before submitted code ran").toHaveAttribute("data-early-bootstraps", "0")
  const early: unknown = await quotedHtml.evaluate((element) => {
    const view = element.ownerDocument.defaultView
    return view !== null && "early" in view ? view.early : undefined
  })
  expect(early, "Submitted script ran after the frame bootstrap").toBe(1)

  const bogusFrame = page.frameLocator('[title="Bogus comment preview"]')
  await expect(bogusFrame.getByRole("heading", { name: "Bogus comment" })).toBeVisible()
  const frameMode = await bogusFrame.locator("html").evaluate((element) => element.ownerDocument.compatMode)
  const tab = await page.context().newPage()
  await tab.goto(bogus)
  const tabMode = await tab.locator("html").evaluate((element) => element.ownerDocument.compatMode)
  expect(frameMode, "Frame rendering mode after bogus comments before the doctype").toBe("CSS1Compat")
  expect(tabMode, "Tab rendering mode after bogus comments before the doctype").toBe("CSS1Compat")
  expect(frameMode, "Frame and tab keep the same rendering mode").toBe(tabMode)
  await tab.close()
  console.log("Quoted SYSTEM frame: bootstrap ran before window.early was set; bogus comment frame and tab: CSS1Compat")
})

test("two live frames get distinct private signals and remove their first script before submitted code; the tab runs zero bootstraps", async ({ page, fixture }) => {
  const { frame: first } = await openDesk(page, fixture)
  await first.owner().evaluate((element, entry) => {
    const second = document.createElement("iframe")
    second.title = "Second preview"
    second.setAttribute("sandbox", "allow-scripts allow-same-site-none-cookies")
    second.src = entry
    element.after(second)
  }, fixture.entry)
  const frames = [first, page.frameLocator('[title="Second preview"]')] as const
  const signals: string[] = []
  for (const frame of frames) {
    await expect(frame.owner(), "Each iframe receives a random bootstrap signal").toHaveAttribute("data-signal", /^[a-f0-9]{32}$/)
    const token = await frame.owner().getAttribute("data-signal")
    if (token === null) throw new Error("Missing frame signal")
    signals.push(token)
  }
  expect(new Set(signals).size, "Independent frame signals").toBe(2)
  const { tab } = await openTab(page, fixture.entry)
  for (const [label, document, count] of [
    ["Frame 1", frames[0], "1"], ["Frame 2", frames[1], "1"], ["Tab", tab, "0"],
  ] as const) {
    const html = document.locator("html")
    await expect(html, `${label} annotation layer at submitted script start`).toHaveAttribute("data-annotation-layers", count)
    await expect(html, `${label} bootstrap elements at submitted script start`).toHaveAttribute("data-bootstrap-elements", "0")
    const sources = await html.getAttribute("data-visible-signal-sources")
    expect(sources, `${label} submitted script captured observable values`).toBeTruthy()
    for (const signal of signals) {
      expect(sources, `${label} submitted script cannot read a frame signal`).not.toContain(signal)
    }
    console.log(`${label}: ${count === "1"
      ? "bootstrap ran first and removed its element before the submitted script"
      : "zero annotation bootstraps"}`)
  }
})
