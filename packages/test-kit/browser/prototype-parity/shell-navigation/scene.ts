import { desktop, parity, scale } from "../config.ts"
import { readFile } from "node:fs/promises"
import { basename } from "node:path"
import { expect, type Browser, type Locator, type Page } from "@playwright/test"
import { queue } from "../../../fixtures/prototype-parity/shell-navigation/queue.ts"
import { deskUploads, samples } from "../../../fixtures/prototype-parity/shell-navigation/uploads.ts"
import { footerButton, sessions } from "../../../goldens/prototype-parity/shell-navigation/queue.ts"
import { footer } from "../../../goldens/prototype-parity/shell-navigation/shell.ts"
import { readSidebar } from "../../inbox/read.ts"
import { contains } from "./footprint.ts"
import { compareLabels, differences, pixels, type Raster, type Rectangle } from "../shared/compare.ts"
import { capture } from "../shared/evidence.ts"
import { glyphBounds, labels, openPrototype, reflowQueue, replaceArtwork } from "../shared/reference.ts"

const display = new Map(Object.entries(sessions))

export interface Scene {
  readonly filename: string
  readonly rectangles: readonly Rectangle[]
  // The one rectangle outside which no pixel may differ: the footer button, or what an overlay's blur adds to it.
  readonly masks: readonly Rectangle[]
  // Drives one implementation to the scene. The prototype and the product share the same steps.
  readonly drive: (page: Page) => Promise<void>
  readonly sessions: (page: Page) => Locator
  readonly artwork: (page: Page) => Locator
  // The approved data substitutions of the checking prototype, other than session IDs and artwork.
  readonly reflow: (page: Page, ids: readonly string[]) => Promise<void>
}

const badges = ':is([id^="inbox-row-"], section[aria-label="Előnézet"] header) [data-slot="badge"]:nth-child(3)'

// The queue's session badges, artwork and the stage 1 substitutions of the checking prototype.
export const queueScene = {
  sessions: (page: Page) => page.locator(badges),
  artwork: (page: Page) => page.locator('section[aria-label="Várakozók"] [id^="inbox-row-"] img, section[aria-label="Előnézet"] img'),
  reflow: async (page: Page, ids: readonly string[]) => { await reflowQueue(page, badges, ids, (await samples()).issues) },
}

export async function ready(page: Page) {
  await expect(page.locator('section[aria-label="Várakozók"] [id^="inbox-row-"][aria-current="true"]')).toHaveCount(1)
}

export async function openReference(page: Page) {
  await page.clock.setFixedTime(new Date(queue.clock))
  await openPrototype(page)
}

export async function samplePictures() {
  const uploads = await deskUploads((await samples()).reviews)
  const pictures = new Map(uploads.flatMap(({ files }) => files.map((file) => [file.name, file.bytes] as const)))
  const media = new URL("../../../fixtures/prototype/media/", import.meta.url)
  const svgs = await Promise.all([...pictures.keys()].filter((name) => /^picture-\d+\.png$/u.test(name)).map(async (name) => {
    const svg = name.replace(/\.png$/u, ".svg")
    return [svg, await readFile(new URL(svg, media), "utf8")] as const
  }))
  // The prototype inlines some pictures as SVG data URLs. Their sample file is the one with the same text.
  const name = (src: string) => src.startsWith("data:image/svg+xml")
    ? svgs.find(([, text]) => text === decodeURIComponent(src.slice(src.indexOf(",") + 1)))?.[0] ?? src
    : basename(new URL(src).pathname)
  return (src: string) => {
    const bytes = pictures.get(name(src).replace(/\.svg$/u, ".png"))
    if (!bytes) throw new Error(`Missing sample picture for ${src}`)
    return Buffer.from(bytes)
  }
}

export async function readArtwork(images: Locator) {
  return images.evaluateAll((nodes) => Promise.all(nodes.map(async (node) => {
    if (!(node instanceof HTMLImageElement)) throw new Error("Expected an image")
    await node.decode()
    const response = await fetch(node.currentSrc)
    if (!response.ok) throw new Error("Missing scene image")
    return { width: node.naturalWidth, height: node.naturalHeight, src: node.currentSrc, data: new Uint8Array(await response.arrayBuffer()).toBase64() }
  })))
}

export async function removeIssueTitles(page: Page) {
  const { issues } = await samples()
  await page.evaluate((issues) => {
    for (const span of document.querySelectorAll('[data-sidebar="menu-button"] > span')) {
      const issue = issues.find(({ key, title }) => span.textContent === key + " " + title)
      if (issue) span.textContent = issue.key
    }
  }, issues)
}

// The footer's button at its exact bounds. The prototype shows its demo button, the product the permission control.
async function checkFooter(page: Page, label: string) {
  const button = page.getByText(label, { exact: true })
  await expect(button).toHaveCount(1)
  await expect(button).toBeVisible()
  await expect(button).toHaveJSProperty("tagName", "BUTTON")
  expect(await button.boundingBox()).toEqual({ x: footerButton.x / scale, y: footerButton.y / scale,
    width: footerButton.width / scale, height: footerButton.height / scale })
}

// The sidebar's saved issues, in order, with their waiting counts.
async function readTasks(page: Page, count: number) {
  const { entries } = await readSidebar(page)
  expect(entries).toHaveLength(3 + count)
  return entries.slice(3)
}

// The original reference, the checking reference with the approved substitutions, and the product's labels and pixels.
const withLabels = (tasks: Awaited<ReturnType<typeof readTasks>>, labels: readonly { label: string }[]) => {
  expect(tasks.map(({ label }) => label)).toEqual(labels.map(({ label }) => label))
  return tasks.map(({ count }) => count)
}

async function referenceScenes(scene: Scene, page: Page, browser: Browser) {
  const [picture, { issues }] = await Promise.all([samplePictures(), samples()])
  const titled = issues.map(({ key, title }) => ({ label: key + " " + title }))
  const keyed = issues.map(({ key }) => ({ label: key }))
  await openReference(page)
  await scene.drive(page)
  const original = pixels(await capture(page, "shell-navigation", "reference", scene.filename))
  expect([original.width, original.height]).toEqual([desktop.width, desktop.height])
  await checkFooter(page, footer.prototype)
  const counts = withLabels(await readTasks(page, issues.length), titled)
  expect(counts).toHaveLength(issues.length)
  const names = await labels(scene.sessions(page))
  const ids = names.map(({ text }) => {
    const id = [...display].find(([, name]) => name === text)?.[0]
    if (!id) throw new Error(`Unknown session name ${text}`)
    return id
  })
  expect(await glyphBounds(page, scene.sessions(page), ids, original, names)).toEqual(scene.rectangles)

  const probe = await browser.newPage({ viewport: queue.viewport, deviceScaleFactor: scale, colorScheme: queue.colorScheme })
  await openReference(probe)
  await scene.drive(probe)
  expect(await labels(scene.sessions(probe))).toEqual(names)
  await checkFooter(probe, footer.prototype)
  expect(withLabels(await readTasks(probe, issues.length), titled), "the checking reference starts as the original").toEqual(counts)
  await scene.sessions(probe).evaluateAll((elements, ids) => {
    elements.forEach((element, index) => { element.textContent = ids[index] ?? "" })
  }, ids)
  await scene.reflow(probe, ids)
  expect(withLabels(await readTasks(probe, issues.length), keyed), "only the checking reference loses the issue titles").toEqual(counts)
  const sources = (await readArtwork(scene.artwork(probe))).map(({ src }) => "data:image/png;base64," + picture(src).toString("base64"))
  await replaceArtwork(scene.artwork(probe), sources)
  const images = await readArtwork(scene.artwork(probe))
  expect(images.map(({ src }) => src)).toEqual(sources)
  const measurements = images.map(({ width, height, data }) => ({ width, height, data }))
  if (new Set(sources).size > 1) {
    await replaceArtwork(scene.artwork(probe), sources.toReversed())
    expect((await readArtwork(scene.artwork(probe))).map(({ data }) => data)).not.toEqual(images.map(({ data }) => data))
    await replaceArtwork(scene.artwork(probe), sources)
  }
  const expected = await labels(scene.sessions(probe))
  expect(expected.map(({ text }) => text)).toEqual(ids)
  const checking = pixels(await probe.screenshot({ animations: parity.screenshot.animations }))
  await probe.close()

  return { issues, keyed, counts, ids, original, checking, measurements, expected }
}

export async function compareScene(scene: Scene, page: Page, browser: Browser, deskUrl: string) {
  const reference = await referenceScenes(scene, page, browser)
  const { issues, keyed, counts, ids, original, checking, measurements, expected } = reference
  await page.goto(deskUrl)
  await scene.drive(page)
  expect((await readArtwork(scene.artwork(page))).map(({ width, height, data }) => ({ width, height, data }))).toEqual(measurements)
  const actual = pixels(await capture(page, "shell-navigation", "result", scene.filename))
  expect(await page.evaluate(() => [isSecureContext, Notification.permission])).toEqual([true, "default"])
  await checkFooter(page, footer.product)
  expect(withLabels(await readTasks(page, issues.length), keyed), "the product shows the issue keys").toEqual(counts)
  const result = await labels(scene.sessions(page))
  expect(result.map(({ text }) => text)).toEqual(ids)
  expect.soft(compareLabels(expected, result)).toEqual([])
  return { original, checking, actual }
}

// Flips the lowest bit of one pixel of a copy.
const flip = (raster: Raster, { x, y }: { x: number; y: number }) => {
  const data = raster.data.slice()
  data[y * raster.width + x] = (data[y * raster.width + x] ?? 0) ^ 1
  return { ...raster, data }
}

export function report({ filename, masks }: Scene, { original, checking, actual }: Record<"original" | "checking" | "actual", Raster>) {
  const counts = {
    raw: differences(original, actual, []),
    reflow: differences(original, checking, []),
    outside: differences(checking, actual, masks),
  }
  console.log(filename, counts)
  // One changed pixel outside the mask must count, so the comparison of this scene can fail.
  const changed = { ...actual, data: actual.data.slice() }
  changed.data[0] = (changed.data[0] ?? 0) ^ 1
  expect(differences(checking, changed, masks)).toBe(counts.outside + (checking.data[0] === actual.data[0] ? 1 : -1))
  // The mask is one rectangle. A pixel just outside each of its four sides must fail, and one at each corner inside must not.
  const [mask, ...rest] = masks
  if (!mask || rest.length > 0) throw new Error("Expected one mask rectangle")
  const right = mask.x + mask.width
  const bottom = mask.y + mask.height
  const outside = [{ x: mask.x, y: mask.y - 1 }, { x: mask.x - 1, y: mask.y }, { x: right, y: mask.y }, { x: mask.x, y: bottom }]
  const inside = [{ x: mask.x, y: mask.y }, { x: right - 1, y: mask.y }, { x: mask.x, y: bottom - 1 }, { x: right - 1, y: bottom - 1 }]
  for (const point of outside) {
    expect(contains(mask, point)).toBe(false)
    expect(differences(checking, flip(checking, point), masks), `a pixel at ${JSON.stringify(point)} just outside the mask`).toBe(1)
  }
  for (const point of inside) {
    expect(contains(mask, point)).toBe(true)
    expect(differences(checking, flip(checking, point), masks), `a pixel at ${JSON.stringify(point)} inside the mask`).toBe(0)
  }
  return counts
}
