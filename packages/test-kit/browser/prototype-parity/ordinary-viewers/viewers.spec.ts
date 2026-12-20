import { scale } from "../config.ts"
import { Struct } from "effect"
import { expect, type Page } from "@playwright/test"
import { queue } from "../../../fixtures/prototype-parity/shell-navigation/queue.ts"
import { agentMarkers, seedViewers, viewerUploads } from "../../../fixtures/prototype-parity/ordinary-viewers/uploads.ts"
import { queueUploads, samples } from "../../../fixtures/prototype-parity/shell-navigation/uploads.ts"
import { scenes } from "../../../fixtures/prototype-parity/ordinary-viewers/variants.ts"
import { readDeskReviews } from "../../app-routes/api.ts"
import { deskTest } from "../shared/service.ts"
import { archivedHistory } from "./history.ts"
import { keppar } from "./image.ts"
import { figyelmeztetesScene, huzoScene, kulonbsegScene, mobilScene, modes, szinScene } from "./image-modes.ts"
import {
  imageLifecycle, imagePersistence, negativeControls, textLifecycle, textPersistence, variantClosed, variantLifecycle,
  variantNote, videoLifecycle, videoPersistence, videoTimeOnly,
} from "./marks.ts"
import { jelolesSzovegScene, szovegScene } from "./text.ts"
import { variantScene } from "./variants.ts"
import { videoScene } from "./video.ts"

const test = deskTest()
test.use({ viewport: queue.viewport, colorScheme: queue.colorScheme })

const selectedWidth = (page: Page) => page.getByRole("group", { name: "Szélesség" }).locator("[data-pressed]")
const columns = (page: Page) =>
  page.locator('img[alt="Előtte"], img[alt="Utána"]').evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().width))

async function openPrototypePrice(page: Page) {
  await page.clock.setFixedTime(new Date(queue.clock))
  await page.goto(new URL("../../../../../docs/artifact/site/proto/index.html?review=r-price", import.meta.url).href)
  await expect(selectedWidth(page)).toHaveText("390 px")
  return columns(page)
}

test("r-price opens on 390 with the persisted agent marks and the prototype column width", async ({ page, browser, deskUrl }) => {
  const snapshot = await samples()
  const expected = snapshot.reviews.find((review) => review.id === "r-price")?.markers ?? []
  expect(expected.map(({ n, sideId, width }) => [n, sideId, width])).toEqual([[1, "b", 390], [2, "b", 390]])
  const reference = await browser.newPage({ viewport: queue.viewport, deviceScaleFactor: scale, colorScheme: queue.colorScheme })
  const prototypeColumns = await openPrototypePrice(reference)
  await reference.close()

  const saved = await seedViewers(deskUrl, await viewerUploads(snapshot.reviews), snapshot.submissions)
  const price = (await readDeskReviews(deskUrl)).find((review) => review.id === saved.get("r-price"))
  const persisted = price?.markers.map((marker) => Struct.omit(marker, ["id"]))
  expect(persisted).toEqual(agentMarkers(expected))
  expect(price?.markers.every(({ id }) => id !== "")).toBe(true)

  await page.goto(`${deskUrl}/?review=${String(saved.get("r-price"))}`)
  await expect(selectedWidth(page)).toHaveText("390 px")
  expect(await columns(page)).toEqual(prototypeColumns)
})

test("negative control: without the seeded marks the viewer opens on 320 and the columns differ", async ({ page, browser, deskUrl }) => {
  const snapshot = await samples()
  const reference = await browser.newPage({ viewport: queue.viewport, deviceScaleFactor: scale, colorScheme: queue.colorScheme })
  const prototypeColumns = await openPrototypePrice(reference)
  await reference.close()
  const saved = await seedViewers(deskUrl, await queueUploads(snapshot.reviews), snapshot.submissions)
  await page.goto(`${deskUrl}/?review=${String(saved.get("r-price"))}`)
  await expect(selectedWidth(page)).toHaveText("320 px")
  expect(await columns(page)).not.toEqual(prototypeColumns)
})

test("keppar.png matches the prototype outside the footer button", async ({ page, browser, deskUrl }) => {
  await keppar({ page, browser, deskUrl })
})

test("szoveg.png matches the prototype outside the footer button", async ({ page, browser, deskUrl }) => {
  await szovegScene({ page, browser, deskUrl })
})

test("jeloles-szoveg.png matches the prototype outside the footer button", async ({ page, browser, deskUrl }) => {
  await jelolesSzovegScene({ page, browser, deskUrl })
})

test("video.png matches the prototype outside the footer button", async ({ page, browser, deskUrl }) => {
  await videoScene({ page, browser, deskUrl })
})

test("keppar-huzo.png matches the prototype", async ({ page, browser, deskUrl }) => {
  await huzoScene({ page, browser, deskUrl })
})

test("keppar-kulonbseg.png matches the prototype", async ({ page, browser, deskUrl }) => {
  await kulonbsegScene({ page, browser, deskUrl })
})

test("figyelmeztetes.png matches the prototype", async ({ page, browser, deskUrl }) => {
  await figyelmeztetesScene({ page, browser, deskUrl })
})

test("keppar-mobil.png matches the prototype", async ({ page, browser, deskUrl }) => {
  await mobilScene({ page, browser, deskUrl })
})

test("jeloles-szin.png matches the prototype", async ({ page, browser, deskUrl }) => {
  await szinScene({ page, browser, deskUrl })
})

test("the four image kinds offer their modes and sizes as the prototype does", async ({ page, deskUrl }) => {
  await modes({ page, deskUrl })
})

for (const scene of Object.values(scenes)) {
  test(`${scene.filename} matches the prototype`, async ({ page, browser, deskUrl }) => {
    await variantScene({ page, browser, deskUrl }, scene)
  })
}

test("history: the archived viewer keeps the first round while the current route shows the second", async ({ page, deskUrl }) => {
  await archivedHistory({ page, deskUrl })
})

for (const shape of ["rect", "ellipse"] as const) {
  test(`marks: image lifecycle drawn as ${shape}`, async ({ page, browser, deskUrl }) => {
    await imageLifecycle({ page, browser, deskUrl }, shape)
  })

  test(`marks: variant lifecycle drawn as ${shape}`, async ({ page, browser, deskUrl }) => {
    await variantLifecycle({ page, browser, deskUrl }, shape)
  })

  test(`marks: video lifecycle drawn as ${shape}`, async ({ page, browser, deskUrl }) => {
    await videoLifecycle({ page, browser, deskUrl }, shape)
  })
}

test("marks: text lifecycle", async ({ page, browser, deskUrl }) => {
  await textLifecycle({ page, browser, deskUrl })
})

test("marks: image persistence", async ({ page, browser, deskUrl }) => {
  await imagePersistence({ page, browser, deskUrl })
})

test("marks: text persistence", async ({ page, browser, deskUrl }) => {
  await textPersistence({ page, browser, deskUrl })
})

test("marks: video persistence", async ({ page, browser, deskUrl }) => {
  await videoPersistence({ page, browser, deskUrl })
})

test("marks: video time only", async ({ page, browser, deskUrl }) => {
  await videoTimeOnly({ page, browser, deskUrl })
})

for (const kind of ["comment", "decision"] as const) {
  test(`marks: variant ${kind} survives closing the enlargement`, async ({ page, browser, deskUrl }) => {
    await variantNote({ page, browser, deskUrl }, kind)
  })
}

test("marks: a closed variants review offers no drawing or row action", async ({ page, browser, deskUrl }) => {
  await variantClosed({ page, browser, deskUrl })
})

test("marks: negative controls", () => {
  negativeControls()
})
