import { compareLabels } from "../shared/labels.ts"
import { differences } from "../shared/compare.ts"
import { replaceArtwork } from "../shared/artwork.ts"
import { rendered, matches as sameValue } from "@easter-review-desk/browser-harness/browser/rendered"
import { scale } from "@easter-review-desk/test-fixtures/browser/review-flows/config"
import { expect, type Page } from "@playwright/test"
import { queue } from "@easter-review-desk/test-fixtures/review-flows/shell-navigation/queue"
import { queueImages, queueUploads, samples, seedQueue } from "@easter-review-desk/test-fixtures/review-flows/shell-navigation/uploads"
import { readDeskReviews } from "@easter-review-desk/test-fixtures/browser/app-routes/api"
import { footerButton } from "../../../goldens/review-flows/shell-navigation/queue.ts"
import * as prototype from "../../../goldens/review-flows/shell-navigation/prototype.ts"
import { readGroups, readPreview, readRow, readSelectedId, readSidebar } from "../../inbox/read.ts"
import { deskTest } from "../shared/service.ts"
import { checkSessionLayout, groupingRowHeight, ready } from "./scene.ts"

const test = deskTest()
test.use({ viewport: queue.viewport, colorScheme: queue.colorScheme })

const keys = queue.groups.flat()

test("OA2 rejects one unmasked pixel, wrong dimensions, incomplete IDs and shifted baselines", () => {
  const image = { width: 3, height: 1, data: Uint32Array.of(0, 0, 0) }
  const mask = [{ x: 1, y: 0, width: 1, height: 1 }]
  const changed = { ...image, data: Uint32Array.of(0, 0, 1) }
  expect(differences(image, changed, mask)).toBe(1)
  expect(differences(image, { ...image, data: Uint32Array.of(0, 1, 0) }, mask)).toBe(0)
  expect(differences(image, changed, [])).toBe(1)
  expect(() => differences(image, { ...image, width: 1, height: 3 }, mask)).toThrow("Wrong PNG dimensions")

  const label = { text: "s-w27", baseline: 118 }
  expect(compareLabels([label], [label])).toEqual([])
  for (const actual of [{ ...label, text: "s-w2" }, { ...label, baseline: 119 }]) {
    expect(compareLabels([label], [actual])).toEqual([{ index: 0, expected: label, actual }])
  }
  expect(() => compareLabels([label], [])).toThrow("Wrong session label count")
})

async function selectCart(page: Page, id: (key: string) => string) {
  await ready(page)
  expect(await rendered(page, () => readSelectedId(page), sameValue(id("r-admin-batch")))).toBe(id("r-admin-batch"))
  await page.keyboard.press("j")
  expect(await rendered(page, () => readSelectedId(page), sameValue(id("r-cart")))).toBe(id("r-cart"))
  expect(page.viewportSize()).toEqual(queue.viewport)
  expect(await page.evaluate(() => devicePixelRatio)).toBe(scale)
  const groups = await readGroups(page)
  expect(groups.map((group) => group.ids)).toEqual(queue.groups.map((group) => group.map(id)))
  const row = await readRow(page, id("r-cart"))
  const preview = await readPreview(page)
  expect(row.selected).toBe(true)
  expect(preview.title).toBe("Kosár oldal: a referencia és a miénk")
  expect(preview.question).toBe("A referencia ajándék sort és jobb oldali összesítőt mutat, a miénk nem. Kövessük?")
  expect(row).toMatchObject({ title: preview.title, question: preview.question })
  expect(preview.images.map((image) => image.visible && image.naturalWidth)).toEqual([1440, 1440])
  expect(preview.options.map((option) => option.label)).toEqual(["Maradhat így", "Kövessük a referenciát"])
  expect(preview.openButton).toMatchObject({ visible: true, kbdVisible: true, enterText: "Enter" })
  // The wordmark now carries the first header line as its accessible name.
  const wordmark = page.locator('[data-slot="sidebar-header"]').getByRole("img")
  await expect(wordmark).toBeVisible()
  const { headerLines, entries } = await readSidebar(page)
  const sidebar = { headerLines: [await wordmark.getAttribute("aria-label"), ...headerLines], entries }
  expect(sidebar.entries.map((entry) => entry.count)).toEqual(["12", null, "2", "3", "5", "2", "1", "1"])
  return { sidebar, headings: groups.map((group) => group.heading), options: preview.options, comment: preview.comment }
}

const badgeSelector = ':is([id^="inbox-row-"], section[aria-label="Előnézet"] header) [data-slot="badge"]:nth-child(3)'
const searchButton = (page: Page) => page.getByRole("button", { name: "Keresés ⌘K", exact: true })
const warning = "Szélesség eltér"

async function checkFooter(page: Page, name: string) {
  const button = page.getByRole("button", { name, exact: true })
  await expect(button).toBeVisible()
  expect(await button.boundingBox()).toEqual({ x: footerButton.x / scale, y: footerButton.y / scale,
    width: footerButton.width / scale, height: footerButton.height / scale })
}

async function checkDialogs(page: Page) {
  const palette = page.getByRole("dialog", { name: "Keresés" })
  await searchButton(page).click()
  await expect(palette.getByPlaceholder("Keresés...")).toBeFocused()
  await page.keyboard.press("Control+k")
  await expect(palette).toBeHidden()

  const help = page.getByRole("dialog", { name: "Billentyűk" })
  const trigger = page.getByRole("button", { name: "Billentyűk", exact: true })
  await trigger.click()
  await expect(help).toHaveAccessibleDescription("Billentyűparancsok a navigációhoz.")
  await expect(help.getByRole("listitem")).toHaveText([
    "Következő sorJ / ↓", "Előző sorK / ↑", "Kijelölt tétel megnyitása⏎Enter",
    "Előző várakozó tétel[", "Következő várakozó tétel]", "Vissza a listáhozEsc", "Keresés⌘K / Ctrl K",
  ])
  await page.keyboard.press("Escape")
  await expect(help).toBeHidden()
  await trigger.click()
  await expect(help).toBeVisible()
  await page.mouse.click(10, 10)
  await expect(help).toBeHidden()
}

const thumb = (page: Page) => page.locator('section[aria-label="Várakozók"] [data-slot="scroll-area-thumb"]')

async function geometry(page: Page) {
  const viewport = page.locator('section[aria-label="Várakozók"] [data-slot="scroll-area-viewport"]')
  return {
    ...await viewport.evaluate(({ scrollHeight, clientHeight, scrollTop }) => ({ scrollHeight, clientHeight, scrollTop })),
    thumb: await thumb(page).isVisible() ? await thumb(page).boundingBox() : null,
  }
}

function artwork(page: Page, id: (key: string) => string) {
  const rows = keys.slice(0, 3).map((key) => `#inbox-row-${id(key)} img`)
  return page.locator([...rows, 'section[aria-label="Előnézet"] img'].join(", "))
}

async function readArtwork(images: ReturnType<typeof artwork>) {
  return images.evaluateAll((nodes) => Promise.all(nodes.map(async (node) => {
    if (!(node instanceof HTMLImageElement)) throw new Error("Expected an image")
    await node.decode()
    const response = await fetch(node.currentSrc)
    if (!response.ok) throw new Error("Missing queue image")
    const bytes = new Uint8Array(await response.arrayBuffer())
    return { width: node.naturalWidth, height: node.naturalHeight, data: bytes.toBase64() }
  })))
}

test("Várakozók after one J", async ({ page, deskUrl }) => {
  const snapshot = await samples()
  const uploads = await queueUploads(snapshot.reviews)
  const pictures = queueImages(uploads)
  const images = pictures.map(({ bytes, width, height }) => ({
    width, height, data: Buffer.from(bytes).toString("base64"),
  }))
  const ids = [...keys, "r-cart"].map((key) => {
    const sample = snapshot.reviews.find((review) => review.id === key)
    if (!sample) throw new Error(`Missing queue sample ${key}`)
    return sample.sessionId
  })
  expect(ids).toContain("s-w27")
  await page.clock.setFixedTime(new Date(queue.clock))
  const original = prototype.queue.layout
  const layout = {
    ...original, clientHeight: original.clientHeight - groupingRowHeight,
    thumb: { ...original.thumb, y: original.thumb.y + groupingRowHeight, height: 275.84375 },
  }

  const saved = await seedQueue(deskUrl, uploads, snapshot.submissions)
  const reviews = await readDeskReviews(deskUrl)
  const checkout = reviews.find((review) => review.id === saved.get("r-checkout1"))
  if (!checkout || !("sides" in checkout)) throw new Error("Missing checkout pair")
  expect(checkout.sides.find((side) => side.label === "Megvalósítás")?.shots.find((shot) => shot.width === 390))
    .toMatchObject({ width: 390, measuredWidth: 400 })
  await page.goto(deskUrl)
  expect(await page.evaluate(() => Notification.permission)).toBe("default")
  const savedId = (key: string) => {
    const id = saved.get(key)
    if (!id) throw new Error(`No saved ID for ${key}`)
    return id
  }
  for (const key of keys) {
    const sample = snapshot.reviews.find((review) => review.id === key)
    expect(reviews.find((review) => review.id === savedId(key))?.issueKey).toBe(sample?.issueKey)
  }
  const result = await selectCart(page, savedId)
  expect(await readArtwork(artwork(page, savedId))).toEqual(images)
  console.log("loaded", await geometry(page))
  expect(await geometry(page)).toEqual(layout)
  await checkFooter(page, "Értesítések engedélyezése")
  const checkoutRow = await readRow(page, checkout.id)
  expect(checkoutRow.title).toBe("Pénztár 1. lépés: terv és megvalósítás")
  expect(checkoutRow.badges).toContain(warning)
  const cart = reviews.find((review) => review.id === savedId("r-cart"))
  if (!cart || !("sides" in cart)) throw new Error("Missing cart pair")
  expect(cart.sides.flatMap((side) => side.shots.map(({ width, measuredWidth }) => [width, measuredWidth])))
    .toEqual([[1440, 1440], [1440, 1440]])
  expect((await readRow(page, cart.id)).badges).not.toContain(warning)
  await expect(page.locator(badgeSelector)).toHaveText(ids, { useInnerText: true })
  await checkSessionLayout(page, page.locator(badgeSelector), "varakozok.png", async () => {
    expect(await rendered(page, () => geometry(page), sameValue(original))).toEqual(original)
  })
  expect(await rendered(page, () => geometry(page), sameValue(layout))).toEqual(layout)
  expect(result).toEqual(prototype.queue.reference)
  await checkDialogs(page)
  const filter = page.getByPlaceholder("Keresés a tételek között")
  await filter.fill("Kosár oldal: a referencia és a miénk")
  await expect(page.locator('[id^="inbox-row-"]')).toHaveCount(1)
  await expect(thumb(page)).toBeHidden()
  const filtered = await geometry(page)
  console.log("filtered", filtered)
  expect(filtered.scrollHeight).toBe(filtered.clientHeight)
  await filter.fill("")
  await expect(page.locator('[id^="inbox-row-"]')).toHaveCount(keys.length)
  await expect(thumb(page)).toBeVisible()
  console.log("restored", await geometry(page))
  expect(await geometry(page)).toEqual(layout)

  const art = artwork(page, savedId)
  const sources = images.map(({ data }) => "data:image/png;base64," + data)
  await replaceArtwork(art, sources.toReversed())
  expect(await readArtwork(art)).not.toEqual(images)
  await replaceArtwork(art, sources)
  expect(await readArtwork(art)).toEqual(images)
  await art.first().evaluate((node) => { node.remove() })
  expect(await readArtwork(art)).not.toEqual(images)
})
