import { expect, type Page } from "@playwright/test"
import { rendered, matches } from "@easter-review-desk/browser-harness/browser/rendered"
import { figyelmeztetes, huzo, kulonbseg, mobil, szin, type ModeScene } from "@easter-review-desk/test-fixtures/review-flows/ordinary-viewers/image-modes"
import { jelolesSzoveg, szoveg } from "@easter-review-desk/test-fixtures/review-flows/ordinary-viewers/text"
import { carousel, scenes } from "@easter-review-desk/test-fixtures/review-flows/ordinary-viewers/variants"
import { video } from "@easter-review-desk/test-fixtures/review-flows/ordinary-viewers/video"
import { keppar } from "@easter-review-desk/test-fixtures/review-flows/ordinary-viewers/viewers"
import { flows } from "@easter-review-desk/test-fixtures/browser/review-flows/config"
import { selectedWidth, settle } from "../../review-flows/ordinary-viewers/scenes.ts"
import { selectSentence } from "../../review-flows/ordinary-viewers/text.ts"
import { act } from "../../review-flows/ordinary-viewers/variants.ts"
import { frameFacts } from "../../review-flows/ordinary-viewers/video.ts"

interface ViewerLabels {
  readonly width: string
  readonly side: string
  readonly draw: string
  readonly drawMark: string
  readonly note: string
  readonly save: string
  readonly zoom: string
  readonly mark: string
  readonly timeline: string
  readonly actions: ReadonlyMap<string, string>
}

interface Viewer {
  readonly filename: string
  readonly sample: string
  readonly viewport?: { width: number; height: number }
  readonly show: (page: Page, labels?: ViewerLabels) => Promise<void>
}

async function press(page: Page, name: string) {
  const button = page.getByRole("button", { name, exact: true })
  await button.click()
  await expect(button).toHaveAttribute("aria-pressed", "true")
}

function activeWidth(page: Page, labels?: ViewerLabels) {
  return labels ? page.getByRole("group", { name: labels.width, exact: true }).locator("[data-pressed]") : selectedWidth(page)
}

async function image(page: Page, scene: ModeScene, labels?: ViewerLabels) {
  if (scene === mobil) {
    await expect(page.getByTestId("image-toolbar").getByRole("button", { name: labels?.side ?? /Egymás mellett/ })).toBeVisible()
    await expect(page.getByRole("button", { name: labels?.draw ?? "Rajzolás", exact: true })).toBeVisible()
    await expect(page.getByTestId("image-shot")).toHaveCount(2)
    return
  }
  await expect(activeWidth(page, labels)).toBeVisible()
  await settle(page)
  if (scene.width) await press(page, String(scene.width) + " px")
  for (const view of scene.views) await press(page, labels?.actions.get(view) ?? view)
  if (scene.draw) {
    const { from, to, color, note } = scene.draw
    await press(page, labels?.drawMark ?? "Jelölés rajzolása")
    const picture = page.locator('img[alt="Utána"]')
    await picture.evaluate((element) => { element.scrollIntoView({ block: "center" }) })
    const box = await picture.boundingBox()
    if (!box) throw new Error("Missing picture to mark")
    await page.mouse.move(box.x + from.x * box.width, box.y + from.y * box.height)
    await page.mouse.down()
    await page.mouse.move(box.x + to.x * box.width, box.y + to.y * box.height, { steps: flows.steps.image })
    await page.mouse.up()
    await expect(page.locator("[data-mark-draft]")).toHaveCount(1)
    await press(page, labels?.actions.get(color) ?? color)
    await page.getByLabel(labels?.note ?? "Mit látsz itt?").fill(note)
    await expect(page.getByRole("button", { name: labels?.save ?? "Mentés", exact: true })).toBeEnabled()
  }
  await page.mouse.move(0, 0)
  await expect(page.getByRole("tooltip")).toHaveCount(0)
}

async function text(page: Page) {
  await expect(page.locator('[data-slot="card"] p')).toHaveCount(2)
  await expect(page.locator("del").first()).toBeVisible()
  await expect(page.locator("ins").first()).toBeVisible()
  await settle(page)
}

export const viewers: readonly Viewer[] = [
  { ...keppar, show: async (page, labels) => { await expect(activeWidth(page, labels)).toHaveText(String(keppar.width) + " px") } },
  ...[huzo, kulonbseg, figyelmeztetes, mobil, szin].map((scene) => ({
    ...scene, show: (page: Page, labels?: ViewerLabels) => image(page, scene, labels),
  })),
  ...Object.values(scenes).map((scene) => ({
    filename: scene.filename, sample: carousel.sample,
    show: async (page: Page, labels?: ViewerLabels) => {
      await expect(page.getByText(Object.keys(carousel.options)[0] ?? "", { exact: true }).first()).toBeVisible()
      await settle(page)
      await act(page, scene, labels && { zoom: labels.zoom, draw: labels.drawMark })
      await expect(page.locator("img")).toHaveCount(scene.sources.length)
    },
  })),
  { ...szoveg, show: text },
  { ...jelolesSzoveg, show: async (page, labels) => {
    await text(page)
    await selectSentence(page, jelolesSzoveg.sentence)
    await expect(page.getByRole("button", { name: labels?.mark ?? /^Megjelölés/ })).toBeVisible()
  } },
  { ...video, show: async (page, labels) => {
    const ready = { loaded: true, drawn: true, multicolour: true }
    expect(await rendered(page, () => frameFacts(page), matches(ready))).toEqual(ready)
    await expect(page.getByRole("group", { name: labels?.timeline ?? "Idővonal" }).getByRole("button")).toHaveCount(video.timestamps.length)
  } },
]
