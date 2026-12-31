import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { expect, type Page } from "@playwright/test"
import { mobil, szin } from "@easter-review-desk/test-fixtures/review-flows/ordinary-viewers/image-modes"
import { jelolesSzoveg } from "@easter-review-desk/test-fixtures/review-flows/ordinary-viewers/text"
import { seedViewers, viewerUploads } from "@easter-review-desk/test-fixtures/review-flows/ordinary-viewers/uploads"
import { scenes } from "@easter-review-desk/test-fixtures/review-flows/ordinary-viewers/variants"
import { video } from "@easter-review-desk/test-fixtures/review-flows/ordinary-viewers/video"
import { queue } from "@easter-review-desk/test-fixtures/review-flows/shell-navigation/queue"
import { samples } from "@easter-review-desk/test-fixtures/review-flows/shell-navigation/uploads"
import { catalogues } from "../app-routes/decision-language.ts"
import { settleEnlargement } from "../review-flows/ordinary-viewers/scenes.ts"
import { seededTest } from "../review-flows/shared/service.ts"
import { settings } from "../theme-screens/settings.ts"
import { viewers } from "../theme-screens/scenes/viewers.ts"
import { activeLanguage, checkScreen, modes } from "./check.ts"
import { fixtureTexts } from "./config.ts"
import { checkPlayer, checkShortcuts, playerFixtures, seekToMark } from "./viewers-video.ts"
import { initial, prepareWeb, switchWeb } from "./web.ts"

const content = fixtureTexts(
  "fixtures/prototype/snapshot.json", "fixtures/review-flows/ordinary-viewers/image-modes.ts",
  "fixtures/review-flows/ordinary-viewers/variants.ts",
)
const test = seededTest(async url => {
  const { reviews, submissions } = await samples()
  return seedViewers(url, await viewerUploads(reviews), submissions)
}, queue.clock)

test.describe.configure({ mode: "parallel" })

function viewerLabels(language: Language) {
  const { editors, video } = catalogues[language]
  const original = catalogues.hu.editors
  return {
    width: editors.image.width, side: editors.side, draw: editors.image.draw, drawMark: editors.mark.draw,
    note: editors.mark.note, save: editors.save, zoom: editors.zoom, mark: editors.text.mark + " M",
    timeline: video.timeline,
    actions: new Map([
      [original.image.slider, editors.image.slider], [original.image.difference, editors.image.difference],
      [original.mark.green, editors.mark.green],
    ]),
  }
}

async function checkMobileSheet(page: Page, language: Language) {
  const { image, side, fit } = catalogues[language].editors
  const sheet = page.getByRole("dialog", { name: image.settings, exact: true })
  await expect(sheet).toBeVisible()
  await expect(sheet.getByRole("group", { name: image.width, exact: true })).toBeVisible()
  for (const name of [side, fit]) {
    await expect(sheet.getByRole("button", { name, exact: true })).toHaveAttribute("aria-pressed", "true")
  }
  await expect(sheet.getByRole("button", { name: image.done, exact: true })).toBeVisible()
  expect(await sheet.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true)
}

type Viewer = typeof viewers[number]
type State = "original" | "controls" | "shortcuts" | { width: number }

function states(viewer: Viewer): State[] {
  if (viewer.filename === video.filename) return ["original", "controls", "shortcuts"]
  if (viewer.filename === mobil.filename && viewer.viewport) {
    return ["original", { width: viewer.viewport.width }, { width: settings.narrowWidth }]
  }
  return ["original"]
}

for (const mode of modes) {
  for (const viewer of viewers) {
    for (const state of states(viewer)) {
      const suffix = typeof state === "object" ? "settings-" + String(state.width) : state
      const name = viewer.filename.replace(/\.png$/, "") + (state === "original" ? "" : "-" + suffix)
      test(`${name} in ${mode}`, async ({ page, deskUrl, seed }) => {
        const id = seed.get(viewer.sample)
        if (!id) throw new Error("Missing viewer " + viewer.sample)
        const start = initial(mode)
        const language = activeLanguage(mode)
        const isVideo = viewer.filename === video.filename
        if (viewer.viewport) {
          const width = typeof state === "object" ? state.width : viewer.viewport.width
          await page.setViewportSize({ width, height: viewer.viewport.height })
        }
        await prepareWeb(page, deskUrl, mode, queue.clock)
        await page.goto(`${deskUrl}/?review=${encodeURIComponent(id)}`)
        await expect(page.locator("html")).toHaveAttribute("lang", start)
        await viewer.show(page, viewerLabels(start))
        let seconds = 0
        if (typeof state === "object") {
          await page.getByTestId("image-toolbar").getByRole("button", { name: catalogues[start].editors.side }).click()
          await settleEnlargement(page)
          await checkMobileSheet(page, start)
        }
        if (state === "controls") seconds = await seekToMark(page, start)
        if (isVideo) await checkPlayer(page, start, seconds)
        if (state === "shortcuts") {
          await page.locator('[data-slot="media-player"]').press("?")
          await checkShortcuts(page, start)
        }
        await switchWeb(page, deskUrl, mode)
        if (mode === "live" && state === "controls") {
          await expect(page.locator("video")).toHaveJSProperty("currentTime", seconds)
          await expect(page.locator("[data-status-announcer-content]")).toHaveText("")
        }
        await settleEnlargement(page)
        if (typeof state === "object") await checkMobileSheet(page, language)
        if (state === "shortcuts") await checkShortcuts(page, language)
        else if (isVideo) await checkPlayer(page, language, seconds)
        if (viewer.filename === jelolesSzoveg.filename) {
          await expect(page.getByRole("button", { name: viewerLabels(language).mark, exact: true })).toBeVisible()
        }
        if (viewer.filename === scenes.jeloles.filename || viewer.filename === szin.filename) {
          const note = viewer.filename === scenes.jeloles.filename ? scenes.jeloles.draw.note : szin.draw?.note
          if (!note) throw new Error("Missing viewer draft note")
          await expect(page.locator("[data-mark-draft]")).toHaveCount(1)
          await expect(page.getByLabel(catalogues[language].editors.mark.note, { exact: true })).toHaveValue(note)
        }
        const fixtures = isVideo ? [id, ...playerFixtures(language, seconds)] : [id]
        await checkScreen(page, name, mode, [...content, ...fixtures])
      })
    }
  }
}
