import { Struct } from "effect"
import { expect, type Page } from "@playwright/test"
import { queue } from "@easter-review-desk/test-fixtures/review-flows/shell-navigation/queue"
import { agentMarkers, seedViewers, viewerUploads } from "@easter-review-desk/test-fixtures/review-flows/ordinary-viewers/uploads"
import { queueUploads, samples } from "@easter-review-desk/test-fixtures/review-flows/shell-navigation/uploads"
import { scenes } from "@easter-review-desk/test-fixtures/review-flows/ordinary-viewers/variants"
import { readDeskReviews } from "@easter-review-desk/test-fixtures/browser/app-routes/api"
import { priceColumns } from "../../../goldens/review-flows/ordinary-viewers/prototype.ts"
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

test("r-price opens on 390 with the persisted agent marks and the prototype column width", async ({ page, deskUrl }) => {
  const snapshot = await samples()
  const expected = snapshot.reviews.find((review) => review.id === "r-price")?.markers ?? []
  expect(expected.map(({ n, sideId, width }) => [n, sideId, width])).toEqual([[1, "b", 390], [2, "b", 390]])

  const saved = await seedViewers(deskUrl, await viewerUploads(snapshot.reviews), snapshot.submissions)
  const price = (await readDeskReviews(deskUrl)).find((review) => review.id === saved.get("r-price"))
  const persisted = price?.markers.map((marker) => Struct.omit(marker, ["id"]))
  expect(persisted).toEqual(agentMarkers(expected))
  expect(price?.markers.every(({ id }) => id !== "")).toBe(true)

  await page.goto(`${deskUrl}/?review=${String(saved.get("r-price"))}`)
  await expect(selectedWidth(page)).toHaveText("390 px")
  expect(await columns(page)).toEqual(priceColumns)
})

test("negative control: without the seeded marks the viewer opens on 320 and the columns differ", async ({ page, deskUrl }) => {
  const snapshot = await samples()
  const saved = await seedViewers(deskUrl, await queueUploads(snapshot.reviews), snapshot.submissions)
  await page.goto(`${deskUrl}/?review=${String(saved.get("r-price"))}`)
  await expect(selectedWidth(page)).toHaveText("320 px")
  expect(await columns(page)).not.toEqual(priceColumns)
})

test("keppar.png: the image pair opens at 390 with its pictures and scrollbar", async ({ page, deskUrl }) => {
  await keppar({ page, deskUrl })
})

test("szoveg.png: the text cards strike the deletions and leave the additions unmarked", async ({ page, deskUrl }) => {
  await szovegScene({ page, deskUrl })
})

test("jeloles-szoveg.png: the selection shows its marking action above it", async ({ page, deskUrl }) => {
  await jelolesSzovegScene({ page, deskUrl })
})

test("video.png: the recording shows its first frame and its timestamps seek", async ({ page, deskUrl }) => {
  await videoScene({ page, deskUrl })
})

test("keppar-huzo.png: the divider shows each picture on its side", async ({ page, deskUrl }) => {
  await huzoScene({ page, deskUrl })
})

test("keppar-kulonbseg.png: the difference view darkens the equal parts", async ({ page, deskUrl }) => {
  await kulonbsegScene({ page, deskUrl })
})

test("figyelmeztetes.png: a width mismatch raises the warning above the picture", async ({ page, deskUrl }) => {
  await figyelmeztetesScene({ page, deskUrl })
})

test("keppar-mobil.png: the phone layout wraps the header and the toolbar", async ({ page, deskUrl }) => {
  await mobilScene({ page, deskUrl })
})

test("jeloles-szin.png: the drawn mark keeps its colour and note", async ({ page, deskUrl }) => {
  await szinScene({ page, deskUrl })
})

test("the four image kinds offer their modes and sizes as the prototype does", async ({ page, deskUrl }) => {
  await modes({ page, deskUrl })
})

for (const scene of Object.values(scenes)) {
  test(`${scene.filename}: the variant cards and their enlargement`, async ({ page, deskUrl }) => {
    await variantScene({ page, deskUrl }, scene)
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
