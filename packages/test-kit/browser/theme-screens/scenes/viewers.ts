import { expect, type Page } from "@playwright/test"
import { rendered, matches } from "../../../src/browser/rendered.ts"
import { figyelmeztetes, huzo, kulonbseg, mobil, szin, type ModeScene } from "../../../fixtures/review-flows/ordinary-viewers/image-modes.ts"
import { jelolesSzoveg, szoveg } from "../../../fixtures/review-flows/ordinary-viewers/text.ts"
import { carousel, scenes } from "../../../fixtures/review-flows/ordinary-viewers/variants.ts"
import { video } from "../../../fixtures/review-flows/ordinary-viewers/video.ts"
import { keppar } from "../../../fixtures/review-flows/ordinary-viewers/viewers.ts"
import { flows } from "../../review-flows/config.ts"
import { selectedWidth, settle } from "../../review-flows/ordinary-viewers/scenes.ts"
import { selectSentence } from "../../review-flows/ordinary-viewers/text.ts"
import { act } from "../../review-flows/ordinary-viewers/variants.ts"
import { frameFacts } from "../../review-flows/ordinary-viewers/video.ts"

interface Viewer {
  readonly filename: string
  readonly sample: string
  readonly viewport?: { width: number; height: number }
  readonly show: (page: Page) => Promise<void>
}

async function press(page: Page, name: string) {
  const button = page.getByRole("button", { name, exact: true })
  await button.click()
  await expect(button).toHaveAttribute("aria-pressed", "true")
}

async function image(page: Page, scene: ModeScene) {
  if (scene === mobil) {
    await expect(page.getByTestId("image-toolbar").getByRole("button", { name: /Egymás mellett/ })).toBeVisible()
    await expect(page.getByRole("button", { name: "Rajzolás", exact: true })).toBeVisible()
    await expect(page.getByTestId("image-shot")).toHaveCount(2)
    return
  }
  await expect(selectedWidth(page)).toBeVisible()
  await settle(page)
  if (scene.width) await press(page, String(scene.width) + " px")
  for (const view of scene.views) await press(page, view)
  if (scene.draw) {
    const { from, to, color, note } = scene.draw
    await press(page, "Jelölés rajzolása")
    const picture = page.locator('img[alt="Utána"]')
    await picture.evaluate((element) => { element.scrollIntoView({ block: "center" }) })
    const box = await picture.boundingBox()
    if (!box) throw new Error("Missing picture to mark")
    await page.mouse.move(box.x + from.x * box.width, box.y + from.y * box.height)
    await page.mouse.down()
    await page.mouse.move(box.x + to.x * box.width, box.y + to.y * box.height, { steps: flows.steps.image })
    await page.mouse.up()
    await expect(page.locator("[data-mark-draft]")).toHaveCount(1)
    await press(page, color)
    await page.getByLabel("Mit látsz itt?").fill(note)
    await expect(page.getByRole("button", { name: "Mentés", exact: true })).toBeEnabled()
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
  { ...keppar, show: async (page) => { await expect(selectedWidth(page)).toHaveText(String(keppar.width) + " px") } },
  ...[huzo, kulonbseg, figyelmeztetes, mobil, szin].map((scene) => ({
    ...scene, show: (page: Page) => image(page, scene),
  })),
  ...Object.values(scenes).map((scene) => ({
    filename: scene.filename, sample: carousel.sample,
    show: async (page: Page) => {
      await expect(page.getByText(Object.keys(carousel.options)[0] ?? "", { exact: true }).first()).toBeVisible()
      await settle(page)
      await act(page, scene)
      await expect(page.locator("img")).toHaveCount(scene.sources.length)
    },
  })),
  { ...szoveg, show: text },
  { ...jelolesSzoveg, show: async (page) => {
    await text(page)
    await selectSentence(page, jelolesSzoveg.sentence)
    await expect(page.getByRole("button", { name: /^Megjelölés/ })).toBeVisible()
  } },
  { ...video, show: async (page) => {
    const ready = { loaded: true, drawn: true, multicolour: true }
    expect(await rendered(page, () => frameFacts(page), matches(ready))).toEqual(ready)
    await expect(page.getByRole("group", { name: "Idővonal" }).getByRole("button")).toHaveCount(video.timestamps.length)
  } },
]
