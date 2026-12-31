import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { catalogues } from "../../app-routes/decision-language.ts"
import { readFile } from "node:fs/promises"
import { expect, type Locator, type Page } from "@playwright/test"
import type { Mode } from "@easter-review-desk/theme-registry/theme-registry"
import { darkQuery } from "@easter-review-desk/theme-preferences/mode"
import { queue } from "@easter-review-desk/test-fixtures/review-flows/shell-navigation/queue"
import { file, postDecision, readDecisionDetail, sha256, uploadReview } from "@easter-review-desk/test-fixtures/browser/app-routes/api"
import { acceptOption } from "../../app-routes/fixtures.ts"
import { zipBytes } from "@easter-review-desk/test-fixtures/browser/app-routes/zip"
import { position } from "../../review-flows/shell-navigation/review.ts"
import { flows } from "@easter-review-desk/test-fixtures/browser/review-flows/config"
import { pixels } from "../../review-flows/shared/compare.ts"
import type { Pair } from "../config.ts"

// The position in the queue is visible. Equal upload times let generated IDs break the tie.
export const variants = [
  { name: "ures", at: "2026-12-11T21:26:00+01:00" },
  { name: "sajat", at: "2026-12-11T21:27:00+01:00" },
  { name: "media", at: "2026-12-11T21:28:00+01:00" },
  { name: "meta", at: "2026-12-11T21:29:00+01:00" },
] as const

async function upload(url: string, variant: string, at: string) {
  const bytes = await readFile(new URL(`../../../fixtures/theme-screens/frames/${variant}.html`, import.meta.url))
  const archive = await zipBytes([{ name: "form/index.html", bytes }])
  const { reviewId } = await uploadReview(url, {
    sessionId: "s-checkout",
    title: "Szállítási cím",
    question: "Menthető a szállítási cím?",
    issueKey: "Kosár",
    page: "Pénztár",
    kind: "html",
    tags: ["html"],
    html: {
      flavor: "mockup",
      widths: [flows.mobile.width],
      states: [{ label: "Űrlap", folder: "form", entry: "index.html" }],
    },
    options: [acceptOption],
  }, [file("upload.zip", archive, "application/zip")], at)
  return reviewId
}

export async function seedFrames(url: string) {
  const ids = new Map<string, string>()
  for (const { name, at } of variants) ids.set(name, await upload(url, name, at))
  const archived = await upload(url, "ures", queue.clock)
  const decision = await postDecision(url, archived, {
    outcome: "accepted", optionId: acceptOption.id, note: "Jóváhagyva.",
  }, queue.clock)
  return { ids, decisionId: decision.id }
}

export async function openFrame(page: Page, url: string, ids: ReadonlyMap<string, string>, index: number, language: Language = "hu") {
  const variant = variants[index]
  const id = variant && ids.get(variant.name)
  if (!id) throw new Error("Missing HTML review")
  await page.goto(`${url}/?review=${encodeURIComponent(id)}`)
  await expect(position(page, language)).toHaveText(`${String(index + 1)} / ${String(variants.length)}`)
  // The missing-extension notice changes the vertical position of the frame.
  await expect(page.getByText(catalogues[language].editors.html.extensionNeeded, { exact: true })).toBeVisible()
  const width = flows.mobile.width
  await page.getByRole("button", { name: `${String(width)} px`, exact: true }).click()
  await page.mouse.move(0, 0)
  const frame = page.locator("iframe")
  await expect(frame).toHaveJSProperty("clientWidth", width)
  const content = frame.contentFrame()
  await expect(content.getByRole("heading", { name: "Szállítási cím" })).toBeVisible()
  await expect(content.getByLabel("Település")).toHaveValue("Szeged")
  await expect(content.locator("html")).toHaveJSProperty("clientWidth", width)
  return frame
}

export async function measureFrame(frame: Locator) {
  const outer = await frame.evaluate((node) => [node.clientWidth, node.clientHeight, devicePixelRatio])
  const content = frame.contentFrame()
  const style = await content.locator("body").evaluate((body) => ({
    viewport: [innerWidth, innerHeight, devicePixelRatio],
    scheme: getComputedStyle(document.documentElement).colorScheme,
    background: getComputedStyle(body).backgroundColor,
    text: getComputedStyle(body).color,
  }))
  expect(style.viewport).toEqual(outer)
  const dark = await content.locator("html").evaluate((_, query) => matchMedia(query).matches, darkQuery)
  const png = await frame.screenshot({ animations: "disabled", caret: "hide" })
  const image = pixels(png)
  const corner = Buffer.from(image.data.buffer, image.data.byteOffset, Uint32Array.BYTES_PER_ELEMENT).toString("hex")
  return { ...style, dark, width: image.width, height: image.height, corner, sha256: sha256(png) }
}

type Variant = typeof variants[number]["name"]

function colors(variant: Variant, mode: Mode) {
  if (variant === "sajat") return { background: "rgb(215, 237, 223)", text: "rgb(24, 55, 40)", corner: "d7eddfff" }
  if (mode === "dark") {
    if (variant === "media") return { background: "rgb(16, 37, 69)", text: "rgb(243, 246, 255)", corner: "102545ff" }
    if (variant === "meta") return { background: "rgba(0, 0, 0, 0)", text: "rgb(255, 255, 255)", corner: "121212ff" }
  }
  return { background: "rgba(0, 0, 0, 0)", text: "rgb(0, 0, 0)", corner: "ffffffff" }
}

export async function switchFrame(
  page: Page, frame: Locator, pair: Pair, host: Mode, variant: Variant, hashes: Map<Mode, string>,
) {
  const button = (mode: Mode) => page.getByRole("group", { name: "HTML-oldal színsémája" })
    .getByRole("button", { name: mode === "dark" ? "Sötét HTML-oldal" : "Világos HTML-oldal" })
  await expect(button(pair.mode)).toHaveAttribute("aria-pressed", "true")
  // Keep the Desk fixed while Chrome uses each iframe's color-scheme for its own media query.
  const desk = page.getByRole("button", { name: pair.mode === "dark" ? "Sötét" : "Világos", exact: true })
  await desk.click()
  await page.emulateMedia({ colorScheme: null })
  expect(await page.evaluate(query => matchMedia(query).matches, darkQuery)).toBe(host === "dark")
  const input = frame.contentFrame().getByLabel("Település")
  const original = await input.evaluateHandle(node => node.ownerDocument)
  try {
    await input.fill("Pécs")
    const other: Mode = pair.mode === "light" ? "dark" : "light"
    for (const mode of [other, pair.mode]) {
      await button(mode).press("Space")
      await expect(button(mode)).toHaveAttribute("aria-pressed", "true")
      await expect(desk).toHaveAttribute("aria-pressed", "true")
      await expect(page.locator("html")).toHaveAttribute("data-theme", pair.theme)
      await expect(page.locator("html")).toHaveAttribute("data-mode", pair.mode)
      await expect(frame).toHaveCSS("color-scheme", mode)
      await expect(input).toHaveValue("Pécs")
      expect(await original.evaluate(doc => doc === document)).toBe(true)
      const actual = await measureFrame(frame)
      console.log("Frame switch", JSON.stringify({ host, pair: pair.folder, variant, mode, ...actual }))
      expect(actual).toMatchObject({ ...colors(variant, mode), dark: mode === "dark" })
      const baseline = hashes.get(mode)
      if (baseline === undefined) hashes.set(mode, actual.sha256)
      else expect(actual.sha256).toBe(baseline)
    }
  } finally {
    await original.dispose()
  }
}

// A missing initial review falls back to the inbox. An incomplete archived round
// reaches the product's missing-review and missing-entry views.
export async function openIncompleteRound(page: Page, url: string, decisionId: string, missing: "review" | "entry", language: Language = "hu") {
  await page.goto(url + "/?screen=decisions")
  await page.getByRole("row").filter({ hasText: decisionId }).click()
  const open = page.getByRole("button", { name: catalogues[language].navigation.decision.openItem })
  await expect(open).toBeVisible()
  const detail = await readDecisionDetail(url, decisionId)
  const panes = missing === "entry" ? detail.round.panes?.map((pane) => ({
    ...pane, bundle: { ...pane.bundle, files: {} },
  })) : undefined
  await page.route(url + "/api/decisions/" + decisionId, (route) =>
    route.fulfill({ json: { ...detail, round: { ...detail.round, panes } } }))
  await open.click()
  const title = missing === "entry" ? catalogues[language].editors.html.entryMissing : catalogues[language].review.missing
  await expect(page.getByText(title, { exact: true })).toBeVisible()
  await expect(page.locator("iframe")).toHaveCount(0)
}
