import { sessionLabels } from "../../../goldens/review-flows/labels.ts"
import { checkLabels } from "../shared/labels.ts"
import { scenes } from "../../../goldens/review-flows/shell-navigation/prototype.ts"
import { replaceArtwork } from "../shared/artwork.ts"
import { createHash } from "node:crypto"
import { expect, type Locator, type Page } from "@playwright/test"
import { queue } from "@easter-review-desk/test-fixtures/review-flows/shell-navigation/queue"
import { samples } from "@easter-review-desk/test-fixtures/review-flows/shell-navigation/uploads"
import { footerButton } from "../../../goldens/review-flows/shell-navigation/queue.ts"
import { footer } from "../../../goldens/review-flows/shell-navigation/shell.ts"
import { readSidebar } from "../../inbox/read.ts"
import { scale } from "@easter-review-desk/test-fixtures/browser/review-flows/config"

export interface Scene {
  // Drives the product to the scene.
  readonly drive: (page: Page) => Promise<void>
  readonly sessions: (page: Page) => Locator
  readonly artwork: (page: Page) => Locator
}

const badges = ':is([id^="inbox-row-"], section[aria-label="Előnézet"] header) [data-slot="badge"]:nth-child(3)'

// The queue's session badges and artwork.
export const queueScene = {
  sessions: (page: Page) => page.locator(badges),
  artwork: (page: Page) => page.locator('section[aria-label="Várakozók"] [id^="inbox-row-"] img, section[aria-label="Előnézet"] img'),
}

export async function ready(page: Page) {
  // The selected row renders under the splash before the Desk accepts keyboard input.
  const queue = page.locator('#root:not([inert]) section[aria-label="Várakozók"]')
  await expect(queue.locator('[id^="inbox-row-"][aria-current="true"]')).toHaveCount(1)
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

// The footer's button at its exact bounds: the product shows the permission control.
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

const withLabels = (tasks: Awaited<ReturnType<typeof readTasks>>, labels: readonly { label: string }[]) => {
  expect(tasks.map(({ label }) => label)).toEqual(labels.map(({ label }) => label))
  return tasks.map(({ count }) => count)
}

// The longer grouping label wraps the controls onto a second row. Only the
// queue badges move down one row. The last badge is in the preview.
export const groupingRowHeight = 36

export async function checkSessionLayout(
  page: Page, cells: Locator, filename: keyof typeof scenes | "varakozok.png",
  checkOriginalLayout?: () => Promise<void>,
) {
  const decisions = filename === "dontesek.png" || filename === "dontes-reszlet.png"
  const label = decisions
    ? page.locator('section[aria-label="Döntések"] table thead th:nth-child(5)')
    : page.locator('[aria-label="Csoportosítás"]').getByText("Munkamenet", { exact: true })
  await expect(label).toHaveText("Munkamenet")
  const translated = sessionLabels[filename].map((cell, index, cells) => {
    // The longer Hungarian heading redistributes the auto-sized table columns.
    if (decisions) return { ...cell, left: 984.21875, box: { ...cell.box, x: 976.21875, width: 112.65625 } }
    if (index === cells.length - 1) return cell
    return { ...cell, baseline: cell.baseline + groupingRowHeight, box: { ...cell.box, y: cell.box.y + groupingRowHeight } }
  })
  await checkLabels(cells, { [filename]: translated }, filename)
  const restore = await label.evaluateHandle(element => {
    const children = [...element.childNodes]
    element.textContent = "Session"
    return () => { element.replaceChildren(...children) }
  })
  try {
    await checkLabels(cells, sessionLabels, filename)
    await checkOriginalLayout?.()
  } finally {
    await restore.evaluate(undo => { undo() })
    await restore.dispose()
  }
  await checkLabels(cells, { [filename]: translated }, filename)
}

// The product at the scene: its pictures, footer, issue keys with their counts and session IDs as the prototype had them.
export async function driveScene(scene: Scene, page: Page, deskUrl: string, filename: keyof typeof scenes) {
  const frozen = scenes[filename]
  const { issues } = await samples()
  await page.clock.setFixedTime(new Date(queue.clock))
  await page.goto(deskUrl)
  await scene.drive(page)
  const art = scene.artwork(page)
  const images = await readArtwork(art)
  const artwork = images.map(({ width, height, data }) =>
    ({ width, height, sha256: createHash("sha256").update(data).digest("hex") }))
  expect(artwork).toEqual(frozen.artwork)
  expect(await page.evaluate(() => [isSecureContext, Notification.permission])).toEqual([true, "default"])
  await checkFooter(page, footer.product)
  const keyed = issues.map(({ key }) => ({ label: key }))
  expect(withLabels(await readTasks(page, issues.length), keyed), "the product shows the issue keys").toEqual(frozen.counts)
  await expect(scene.sessions(page)).toHaveText(frozen.ids, { useInnerText: true })
  await checkSessionLayout(page, scene.sessions(page), filename)
  const sources = images.map(({ src }) => src)
  if (new Set(sources).size > 1) {
    await replaceArtwork(art, sources.toReversed())
    expect((await readArtwork(art)).map(({ data }) => data)).not.toEqual(images.map(({ data }) => data))
    await replaceArtwork(art, sources)
    expect(await readArtwork(art)).toEqual(images)
  }
}
