import { matches, rendered } from "@easter-review-desk/browser-harness/browser/rendered"
import { deskConditions } from "@easter-review-desk/browser-harness/config"
import { config as defaults } from "@easter-review-desk/browser-harness/config"
import { screenshotAnimations } from "../../playwright.config.ts"
import { reviewsRoutes } from "@easter-review-desk/http-contract/reviews/group"
import { evidenceUrl, suite } from "./config.ts"
import { mkdir, readFile } from "node:fs/promises"
import { extname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, type Locator, type Page } from "@playwright/test"
import { LIST_SELECTOR } from "../inbox/read.ts"
import { file, postComment, postDecision, readDecisionDetail, readDeskReviews, submitSample, uploadReview, type UploadFile } from "@easter-review-desk/test-fixtures/browser/app-routes/api"
import { authenticate } from "@easter-review-desk/browser-harness/browser/login"
import { startProductionDesk } from "../live-page-submit/service.ts"
import { deskTest } from "./harness.ts"
import { archiveHtmlItem, png, pairItem, textItem, type FixtureItem } from "./fixtures.ts"
import {
  capture,
  expectCleanViewer,
  expectScreen,
  openDeskPage,
  readActiveMenuLabels,
  readMenuLabels,
  waitForDecisionRows,
  waitForInboxRows,
} from "./reads.ts"
const test = deskTest()

const expectedMediaTypes = new Map<string, RegExp>([
  [".css", /^text\/css\b/],
  [".ico", /^image\/(?:x-icon|vnd\.microsoft\.icon)\b/],
  [".js", /^text\/javascript\b/],
  [".png", /^image\/png\b/],
  [".svg", /^image\/svg\+xml\b/],
])

async function expectBuiltStartPage(page: Page, bundle: string): Promise<void> {
  const address = page.url()
  const plainRequest = { headers: { "accept-encoding": "identity" } }
  const response = await page.request.get(address, plainRequest)
  expect(response.status(), address).toBe(200)
  expect(response.headers()["content-type"], address).toMatch(/^text\/html\b/)
  const built = await readFile(join(bundle, "index.html"), "utf8")
  const expectedHtml = built.replace("</head>", '<meta name="review-desk-html-origin" content="" /></head>')
  const html = await response.text()
  expect(html, "start page with the production HTML origin meta").toBe(expectedHtml)
  expect(html.match(/<meta name="review-desk-html-origin" content="" \/>/g), "inserted HTML origin meta").toHaveLength(1)
  await expect(page.locator('meta[name="review-desk-html-origin"]')).toHaveAttribute("content", "")
  const references = await page.evaluate((source) => {
    const start = new DOMParser().parseFromString(source, "text/html")
    const paths = new Set<string>()
    for (const element of start.querySelectorAll("script[src], link[href]")) {
      const value = element.getAttribute("src") ?? element.getAttribute("href")
      if (!value) continue
      const url = new URL(value, location.href)
      if (url.origin === location.origin && url.pathname !== "/") paths.add(url.pathname)
    }
    return [...paths]
  }, html)
  expect(references.length, "built page references").toBeGreaterThan(0)
  for (const path of references) {
    const file = join(bundle, path.slice(1))
    const expected = await readFile(file)
    const media = expectedMediaTypes.get(extname(file))
    if (media === undefined) throw new Error(`Unknown media type for ${path}`)
    const asset = await page.request.get(new URL(address).origin + path, plainRequest)
    expect(asset.status(), path).toBe(200)
    expect(asset.headers()["content-type"], path).toMatch(media)
    expect(Buffer.compare(await asset.body(), expected), path).toBe(0)
  }
}

test("compares the authenticated direct item page and its assets with the web build", async ({ deskBundle, page }) => {
  const desk = await startProductionDesk()
  try {
    await authenticate(page.context(), desk.url)
    const item = textItem({ title: "Közvetlen megnyitás", question: "Megnyílik a tétel?" })
    const { reviewId } = await uploadReview(desk.url, item.meta, item.files)
    const address = new URL("/", desk.url)
    address.searchParams.set("review", reviewId)
    await openDeskPage(page, address.href, deskConditions)
    await expectCleanViewer(page, "Közvetlen megnyitás")
    expect(new URL(page.url()).searchParams.get("review")).toBe(reviewId)
    await expectBuiltStartPage(page, deskBundle)
  } finally {
    await desk.stop()
  }
})

test("serves the built app at the root and shows the waiting queue", async ({ deskUrl, page, request }) => {
  const root = await request.get(deskUrl)
  expect(root.status()).toBe(200)
  const html = await root.text()
  const script = /<script type="module"[^>]+src="(\/assets\/[^"]+\.js)"/u.exec(html)?.[1]
  expect(script, "compiled script reference in index.html").toBeDefined()
  if (script !== undefined) {
    const asset = await request.get(`${deskUrl}${script}`)
    expect(asset.status()).toBe(200)
    expect(asset.headers()["content-type"]).toContain("javascript")
  }
  const pair = await pairItem({ title: "Várakozó képpár", question: "Rendben van a képpár?" })
  const { meta } = textItem({ title: "Várakozó szöveg", question: "Elfogadod a szöveget?" })
  const { reviewId: pairId } = await uploadReview(deskUrl, pair.meta, pair.files, "2026-12-11T19:00:00.000Z")
  const { reviewId } = await uploadReview(deskUrl, meta, [], "2026-12-11T19:01:00.000Z")
  await openDeskPage(page, `${deskUrl}/`, deskConditions)
  await expectScreen(page, "Várakozók")
  await expect(page.locator(LIST_SELECTOR)).toBeVisible()
  await waitForInboxRows(page, [pairId, reviewId])
  expect(await readActiveMenuLabels(page)).toEqual(["Várakozók"])
  await capture(page, "app-inbox.png", defaults.scenarios.desktopWidth, fileURLToPath(evidenceUrl(suite.deskEvidence)))
})

test("opens a saved text item from its direct review address", async ({ deskUrl, page }) => {
  const item = textItem({
    title: "A szállítási díj szövege",
    question: "A díjak szövege egyértelmű?",
    before: { label: "Előtte", text: "A szállítási díj 990 Ft." },
    after: { label: "Utána", text: "A szállítási díj 1 290 Ft." },
  })
  const { reviewId } = await uploadReview(deskUrl, item.meta, item.files, "2026-12-11T19:00:00.000Z")
  await openDeskPage(page, `${deskUrl}/?review=${encodeURIComponent(reviewId)}`, deskConditions)
  await expectCleanViewer(page, "A szállítási díj szövege")
  await expectScreen(page, "A szállítási díj szövege")
  await expect(page.getByTestId("text-columns")).toBeVisible()
  const columns = page.getByTestId("text-columns")
  await expect(columns.getByText("Előtte", { exact: true })).toBeVisible()
  await expect(columns.getByText("Utána", { exact: true })).toBeVisible()
  await expect(columns).toContainText("A szállítási díj 990 Ft.")
  await expect(columns).toContainText("A szállítási díj 1 290 Ft.")
  await capture(page, "app-review.png", defaults.scenarios.desktopWidth, fileURLToPath(evidenceUrl(suite.deskEvidence)))
})

test("falls back to the waiting queue for an unknown review identifier", async ({ deskUrl, page }) => {
  await openDeskPage(page, `${deskUrl}/?review=missing-review-id`, deskConditions)
  await expectScreen(page, "Várakozók")
  await expect(page.locator(LIST_SELECTOR)).toBeVisible()
})

test("falls back to the waiting queue for an unknown screen value", async ({ deskUrl, page }) => {
  await openDeskPage(page, `${deskUrl}/?screen=unknown-screen`, deskConditions)
  await expectScreen(page, "Várakozók")
  await expect(page.locator(LIST_SELECTOR)).toBeVisible()
})

test("opens the decisions and submissions screens from addresses and sidebar entries with active menu state", async ({
  deskUrl,
  page,
}) => {
  const decisionItem = textItem({ title: "Döntésnapló minta", question: "Rendben van a döntésnapló?" })
  const { reviewId: decisionReviewId } = await uploadReview(
    deskUrl,
    decisionItem.meta,
    decisionItem.files,
    "2026-12-11T19:00:00.000Z"
  )
  const savedDecision = await postDecision(
    deskUrl,
    decisionReviewId,
    { outcome: "rejected", note: "A döntésnapló sora valódi írásból." },
    "2026-12-11T19:10:00.000Z"
  )
  const firstPicture = await png(390, 101)
  const secondPicture = await png(390, 111)
  const pictureSource = (bytes: Uint8Array) => `data:image/png;base64,${Buffer.from(bytes).toString("base64")}`
  await submitSample(deskUrl, {
    pageUrl: "https://shop.example/kosar",
    pageTitle: "Kosár",
    marks: [{
      picture: { src: pictureSource(firstPicture), width: 390, height: 234, x: 0, y: 0, w: 1, h: 1 },
      note: "A termék ára nehezen olvasható.",
    }],
  }, "2026-12-11T19:20:00.000Z")
  await submitSample(deskUrl, {
    pageUrl: "https://shop.example/termekek",
    pageTitle: "Termékek",
    marks: [{
      picture: { src: pictureSource(secondPicture), width: 390, height: 234, x: 0, y: 0, w: 1, h: 1 },
      note: "A termékkártyán túl kicsi az ár.",
    }],
    issueKey: "SHOP-101",
    sessionId: "s-coord",
  }, "2026-12-11T19:30:00.000Z")
  await openDeskPage(page, `${deskUrl}/?screen=decisions`, deskConditions)
  await expectScreen(page, "Döntések")
  await expect(page.getByRole("region", { name: "Döntések" })).toBeVisible()
  await waitForDecisionRows(page, [savedDecision.id])
  expect(await readMenuLabels(page)).toEqual(expect.arrayContaining(["Várakozók", "Döntések", "Beküldések"]))
  expect(await readActiveMenuLabels(page)).toEqual(["Döntések"])
  await capture(page, "app-decisions.png", defaults.scenarios.desktopWidth, fileURLToPath(evidenceUrl(suite.deskEvidence)))

  await openDeskPage(page, `${deskUrl}/?screen=submissions`, deskConditions)
  await expectScreen(page, "Beküldések")
  await expect(page.getByRole("region", { name: "Beküldések" })).toBeVisible()
  expect(await readActiveMenuLabels(page)).toEqual(["Beküldések"])
  await capture(page, "app-submissions.png", defaults.scenarios.desktopWidth, fileURLToPath(evidenceUrl(suite.deskEvidence)))

  await openDeskPage(page, `${deskUrl}/`, deskConditions)
  await expectScreen(page, "Várakozók")
  for (const [label, title, region] of [
    ["Döntések", "Döntések", "Döntések"],
    ["Beküldések", "Beküldések", "Beküldések"],
    ["Várakozók", "Várakozók", "Várakozók"],
  ] as const) {
    await page.getByRole("button", { name: label, exact: true }).click()
    await expectScreen(page, title)
    await expect(page.getByRole("region", { name: region })).toBeVisible()
    expect(await readActiveMenuLabels(page)).toEqual([label])
  }
})

test("shows a comment written through the real API on the same item after reloading its address", async ({
  deskUrl,
  page,
}) => {
  const text = "Ellenőrizd a fejlécet a teljes szélességen."
  const { meta } = textItem({ title: "Megjegyzéses tétel", question: "Rendben van a fejléc?" })
  const { reviewId } = await uploadReview(deskUrl, meta, [], "2026-12-11T19:00:00.000Z")
  const address = `${deskUrl}/?review=${encodeURIComponent(reviewId)}`
  await openDeskPage(page, address, deskConditions)
  await expectCleanViewer(page, "Megjegyzéses tétel")
  await expectScreen(page, "Megjegyzéses tétel")
  await postComment(deskUrl, reviewId, text, "2026-12-11T19:05:00.000Z")
  await page.reload()
  await expectCleanViewer(page, "Megjegyzéses tétel")
  await expectScreen(page, "Megjegyzéses tétel")
  expect(new URL(page.url()).searchParams.get("review")).toBe(reviewId)
  await page.getByRole("tab", { name: /^Megjegyzések/ }).click()
  const comments = page.getByRole("tabpanel", { name: /^Megjegyzések/ })
  await expect(comments.getByText(text, { exact: true })).toBeVisible()
})

const issueEvidenceFolder = fileURLToPath(evidenceUrl(suite.scrollEvidence))
const issueClock = "2026-12-11T19:00:00.000Z"
const batchViewportSelector = '[data-batch-list] > [data-slot="scroll-area-viewport"]'

interface Box {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

interface ScrollState {
  readonly clientHeight: number
  readonly scrollHeight: number
  readonly scrollTop: number
  readonly overflowAttribute: boolean
  readonly track: Box | null
  readonly thumb: Box | null
  readonly expectedThumbHeight: number | null
  readonly expectedThumbTop: number | null
}

interface ScrollOffset {
  readonly bounds: Box
  readonly element: string
  readonly scrollTop: number
  readonly scrollLeft: number
  readonly scrollHeight: number
  readonly clientHeight: number
}

interface EditorGeometry {
  readonly focus: string
  readonly detail: Box
  readonly frame: Box
  readonly picture: Box
  readonly wholeNote: Box
  readonly wholeNoteButton: Box
  readonly ancestors: readonly ScrollOffset[]
  readonly list: Pick<ScrollState, "clientHeight" | "scrollHeight" | "scrollTop">
}

async function writeEvidence(page: Page, name: string): Promise<void> {
  await mkdir(issueEvidenceFolder, { recursive: true })
  await page.screenshot({ path: `${issueEvidenceFolder}${name}`, animations: screenshotAnimations })
}

async function solidPng(page: Page, width: number, height: number, hue: number): Promise<Uint8Array> {
  const encoded = await page.evaluate(({ width: canvasWidth, height: canvasHeight, hue: canvasHue }) => {
    const canvas = document.createElement("canvas")
    canvas.width = canvasWidth
    canvas.height = canvasHeight
    const context = canvas.getContext("2d")
    if (context === null) throw new Error("The browser has no canvas context")
    context.fillStyle = `hsl(${String(canvasHue)} 45% 78%)`
    context.fillRect(0, 0, canvasWidth, canvasHeight)
    return canvas.toDataURL("image/png").slice("data:image/png;base64,".length)
  }, { width, height, hue })
  return new Uint8Array(Buffer.from(encoded, "base64"))
}

async function holdMedia(page: Page, deskUrl: string, reviewId: string) {
  const review = (await readDeskReviews(deskUrl)).find((item) => item.id === reviewId)
  if (review?.kind !== "before-after" && review?.kind !== "batch") throw new Error("Missing image review")
  const shots = review.kind === "batch" ? review.frames.map((frame) => frame.shot) : review.sides.flatMap((side) => side.shots)
  return holdImages(page, deskUrl, shots)
}

async function holdImages(page: Page, deskUrl: string, shots: readonly { readonly src: string }[]) {
  const sources = new Set(shots.map((shot) => new URL(shot.src, deskUrl).href))
  const urls = new Set<string>()
  const first = Promise.withResolvers<undefined>()
  const second = Promise.withResolvers<undefined>()
  let open: () => void = () => undefined
  const gate = new Promise<void>((resolve) => {
    open = resolve
  })
  await page.route((url) => sources.has(url.href), async (route) => {
    if (route.request().resourceType() !== "image") return route.continue()
    urls.add(route.request().url())
    first.resolve(undefined)
    if (urls.size === 2) second.resolve(undefined)
    await gate
    await route.continue()
  })
  return { urls, first: first.promise, second: second.promise, release: open }
}

async function settle(probe: Locator): Promise<void> {
  await probe.evaluate(async (element, samples) => {
    await document.fonts.ready
    const finite = document.getAnimations().filter((animation) => {
      const end = animation.effect?.getComputedTiming().endTime
      return typeof end === "number" && Number.isFinite(end)
    })
    await Promise.allSettled(finite.map((animation) => animation.finished))
    const fingerprint = () => {
      const { top, left, height } = element.getBoundingClientRect()
      const offsets: number[] = []
      for (let node: Element | null = element; node !== null; node = node.parentElement) offsets.push(node.scrollTop)
      return [top, left, height, element.clientHeight, element.scrollHeight, ...offsets].join(",")
    }
    let last = ""
    let steady = 0
    while (steady < samples) {
      await new Promise((resolve) => requestAnimationFrame(resolve))
      const next = fingerprint()
      steady = next === last ? steady + 1 : 0
      last = next
    }
  }, suite.stableSamples)
}

function readScroll(viewport: Locator): Promise<ScrollState> {
  return viewport.evaluate((element) => {
    if (!(element instanceof HTMLElement)) throw new Error("The scroll viewport is not an element")
    const visibleBox = (target: Element | null): Box | null => {
      if (!(target instanceof HTMLElement) || !target.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return null
      const { x, y, width, height } = target.getBoundingClientRect()
      return width > 0 && height > 0 ? { x, y, width, height } : null
    }
    const track = element.parentElement?.querySelector(
      ':scope > [data-slot="scroll-area-scrollbar"][data-orientation="vertical"]'
    ) ?? null
    const thumb = track?.querySelector('[data-slot="scroll-area-thumb"]') ?? null
    let expectedThumbHeight: number | null = null
    let expectedThumbTop: number | null = null
    if (track instanceof HTMLElement && thumb instanceof HTMLElement) {
      const trackStyle = getComputedStyle(track)
      const thumbStyle = getComputedStyle(thumb)
      const paddingTop = Number.parseFloat(trackStyle.paddingTop)
      const trackInset = paddingTop + Number.parseFloat(trackStyle.paddingBottom)
      const thumbMargin = Number.parseFloat(thumbStyle.marginTop) + Number.parseFloat(thumbStyle.marginBottom)
      const usable = Math.min(track.offsetHeight, element.clientHeight - trackInset - thumbMargin)
      expectedThumbHeight = Math.max(16, usable * element.clientHeight / element.scrollHeight)
      expectedThumbTop = track.getBoundingClientRect().y + paddingTop + Number.parseFloat(thumbStyle.marginTop)
    }
    return {
      clientHeight: element.clientHeight,
      scrollHeight: element.scrollHeight,
      scrollTop: element.scrollTop,
      overflowAttribute: element.hasAttribute("data-has-overflow-y"),
      track: visibleBox(track),
      thumb: visibleBox(thumb),
      expectedThumbHeight,
      expectedThumbTop,
    }
  })
}

function thumbProblems(state: ScrollState): string[] {
  const problems: string[] = []
  if (!state.overflowAttribute) problems.push("data-has-overflow-y is missing")
  const { track, thumb, expectedThumbHeight, expectedThumbTop } = state
  if (track === null) problems.push("no visible vertical track")
  if (thumb === null) problems.push("no visible vertical thumb")
  if (track === null || thumb === null || expectedThumbHeight === null || expectedThumbTop === null) return problems
  if (thumb.x < track.x || thumb.x + thumb.width > track.x + track.width ||
    thumb.y < track.y || thumb.y + thumb.height > track.y + track.height) {
    problems.push("the thumb leaves its track")
  }
  if (Math.abs(thumb.height - expectedThumbHeight) > suite.thumbTolerancePx) {
    problems.push(`thumb height ${String(thumb.height)}, expected ${String(expectedThumbHeight)}`)
  }
  if (Math.abs(thumb.y - expectedThumbTop) > suite.thumbTolerancePx) problems.push(`thumb top ${String(thumb.y)}, expected ${String(expectedThumbTop)}`)
  return problems
}

function scrollProblems(state: ScrollState, initial: ScrollState): string[] {
  const problems: string[] = []
  if (state.scrollHeight <= initial.scrollHeight) problems.push(`scrollHeight stayed ${String(state.scrollHeight)}`)
  if (state.scrollHeight <= state.clientHeight) problems.push("the content does not overflow")
  if (state.clientHeight !== initial.clientHeight) problems.push(`clientHeight moved to ${String(state.clientHeight)}`)
  if (state.scrollTop !== 0) problems.push(`scrollTop moved to ${String(state.scrollTop)}`)
  return [...problems, ...thumbProblems(state)]
}

async function decodeAll(images: Locator): Promise<number[][]> {
  return images.evaluateAll((elements) => Promise.all(elements.map(async (element) => {
    if (!(element instanceof HTMLImageElement)) throw new Error("Expected an image element")
    await element.decode()
    return [element.naturalWidth, element.naturalHeight]
  })))
}

async function expectDecoded(images: Locator, count: number): Promise<void> {
  const sizes = await decodeAll(images)
  expect(sizes).toHaveLength(count)
  for (const [width, height] of sizes) {
    expect(width, "decoded image width").toBeGreaterThan(0)
    expect(height, "decoded image height").toBeGreaterThan(0)
  }
}

async function expectGrowthToReachTheScrollbar(
  images: Locator,
  viewport: Locator,
  initial: ScrollState,
  count: number
): Promise<ScrollState> {
  await expectDecoded(images, count)
  expect(await rendered(viewport, async () => scrollProblems(await readScroll(viewport), initial), matches([])), "scrollbar after the images decoded")
    .toEqual([])
  return readScroll(viewport)
}

async function expectDelayedPairScrollbar(
  { deskUrl, page }: { readonly deskUrl: string; readonly page: Page },
  viewportOf: (views: Locator) => Locator,
  imageHeight: number,
  evidence?: string
): Promise<number> {
  const [before, after] = await Promise.all([solidPng(page, 390, imageHeight, 20), solidPng(page, 390, imageHeight, 200)])
  const item = await pairItem({ title: "Magas képpár", question: "Látszik a görgetősáv?", issueKey: "SCROLL-1", sessionId: "s-scroll" })
  const { reviewId } = await uploadReview(
    deskUrl,
    item.meta,
    [file("elotte.png", before, "image/png"), file("utana.png", after, "image/png")],
    issueClock
  )
  const held = await holdMedia(page, deskUrl, reviewId)
  try {
    await page.goto(`${deskUrl}/?review=${encodeURIComponent(reviewId)}`, { waitUntil: "domcontentloaded" })
    const images = page.getByTestId("image-shot")
    await expect(images).toHaveCount(2)
    await held.second
    expect(held.urls.size, "held image requests").toBe(2)
    const viewport = viewportOf(page.getByTestId("image-views"))
    await settle(viewport)
    expect(await rendered(viewport, async () => thumbProblems(await readScroll(viewport)), matches([])), "scrollbar before the images")
      .toEqual([])
    const initial = await readScroll(viewport)
    expect(initial.clientHeight, "viewer height before the images").toBeGreaterThan(0)
    expect(initial.scrollHeight, "viewer content before the images").toBeGreaterThan(initial.clientHeight)
    expect(initial.scrollTop).toBe(0)
    held.release()
    await expectDecoded(images, 2)
    await settle(viewport)
    const settled = await readScroll(viewport)
    expect(settled, "scroll area after the images decoded").toEqual(initial)
    if (evidence !== undefined) await writeEvidence(page, evidence)
    return settled.scrollHeight
  } finally {
    held.release()
  }
}

test("shows the final image pair scrollbar before delayed images decode and keeps it", async ({ deskUrl, page }) => {
  const height = await expectDelayedPairScrollbar(
    { deskUrl, page },
    (views) => views.locator("xpath=ancestor::*[@data-slot='scroll-area-viewport'][1]"),
    1800,
    "r-price.png"
  )
  expect(height, "viewer content after the images").toBeGreaterThanOrEqual(1800)
})

for (const imageHeight of [1800, 2100]) {
  test(`shows the final shell scrollbar on a narrow screen before delayed images decode and keeps it (${String(imageHeight)} px)`, async ({ deskUrl, page }) => {
    await page.setViewportSize({ width: suite.mobileWidth, height: suite.mobileHeight })
    const height = await expectDelayedPairScrollbar(
      { deskUrl, page },
      (views) => views.locator("xpath=ancestor::*[@data-slot='scroll-area-viewport'][last()]"),
      imageHeight
    )
    await expect(page.getByTestId("image-toolbar").getByRole("button", { name: /Képbeállítások/ })).toBeVisible()
    // The bottom sheet replaced the wrapped toolbar. Keep both the approved
    // geometry of the original pair and the long-scroll case above 1600 px.
    if (imageHeight === 1800) expect(height).toBe(1591)
    else expect(height).toBeGreaterThanOrEqual(1600)
  })
}

const batchImageWidth = 390
const batchImageHeight = 234

function batchFrames(count: number): { readonly meta: FixtureItem["meta"]; readonly items: readonly { readonly id: string; readonly hue: number }[] } {
  const items = Array.from({ length: count }, (_, index) => ({ id: `scroll-${String(index + 1).padStart(2, "0")}`, hue: index * 31 }))
  return {
    items,
    meta: {
      sessionId: "s-scroll",
      title: "Hosszú sorozat",
      question: "Látszik a kártyalista görgetősávja?",
      kind: "batch",
      issueKey: "SCROLL-2",
      page: "Admin oldalak",
      tags: ["sorozat"],
      frames: items.map(({ id }, index) => ({
        id,
        page: `Oldal ${String(index + 1)}`,
        image: { path: `${id}.png`, width: batchImageWidth, commit: `scroll-${String(index + 1)}` },
      })),
    },
  }
}

test("updates the batch list scrollbar after delayed images decode without interaction", async ({ deskUrl, page }) => {
  const { meta, items } = batchFrames(10)
  const files: UploadFile[] = []
  for (const { id, hue } of items) files.push(file(`${id}.png`, await solidPng(page, batchImageWidth, batchImageHeight, hue), "image/png"))
  const { reviewId } = await uploadReview(deskUrl, meta, files, issueClock)
  const held = await holdMedia(page, deskUrl, reviewId)
  try {
    await page.goto(`${deskUrl}/?review=${encodeURIComponent(reviewId)}`, { waitUntil: "domcontentloaded" })
    const images = page.locator("[data-batch-list] img")
    await expect(images).toHaveCount(10)
    await held.first
    expect(held.urls.size, "held image requests").toBeGreaterThan(0)
    const viewport = page.locator(batchViewportSelector)
    await settle(viewport)
    const initial = await readScroll(viewport)
    expect(initial.clientHeight, "list height before the images").toBeGreaterThan(0)
    expect(initial.scrollTop).toBe(0)
    held.release()
    const settled = await expectGrowthToReachTheScrollbar(images, viewport, initial, items.length)
    expect(settled.scrollHeight, "list content after the images").toBeGreaterThan(initial.scrollHeight)
    await writeEvidence(page, "batch-list.png")
  } finally {
    held.release()
  }
})

test("updates the batch detail scrollbar after a delayed tall image decodes without interaction", async ({ deskUrl, page }) => {
  const { meta, items } = batchFrames(2)
  const files: UploadFile[] = []
  for (const { id, hue } of items) files.push(file(`${id}.png`, await solidPng(page, batchImageWidth, 1800, hue), "image/png"))
  const { reviewId } = await uploadReview(deskUrl, meta, files, issueClock)
  const held = await holdMedia(page, deskUrl, reviewId)
  try {
    await page.goto(`${deskUrl}/?review=${encodeURIComponent(reviewId)}`, { waitUntil: "domcontentloaded" })
    const images = page.locator("[data-batch-detail] img")
    await expect(images).toHaveCount(1)
    await held.first
    expect(held.urls.size, "held image requests").toBeGreaterThan(0)
    const viewport = page.locator("[data-batch-detail]").locator("xpath=ancestor::*[@data-slot='scroll-area-viewport'][1]")
    await settle(viewport)
    const initial = await readScroll(viewport)
    expect(initial.clientHeight, "detail height before the image").toBeGreaterThan(0)
    expect(initial.scrollHeight, "detail content before the image").toBeLessThanOrEqual(initial.clientHeight)
    expect(initial.scrollTop).toBe(0)
    held.release()
    await expectGrowthToReachTheScrollbar(images, viewport, initial, 1)
  } finally {
    held.release()
  }
})

const adminPages = [
  ["dashboard", "Vezérlőpult", 470, 560],
  ["products", "Termékek", 470, 560],
  ["product-edit", "Termék szerkesztése", 472, 560],
  ["orders", "Rendelések", 470, 560],
  ["order-detail", "Rendelés részletei", 472, 560],
  ["customers", "Vásárlók", 470, 560],
  ["coupons", "Kuponok", 470, 560],
  ["analytics-revenue", "Elemzés: bevétel", 470, 560],
  ["analytics-products", "Elemzés: termékek", 470, 560],
  ["settings", "Beállítások", 472, 560],
  ["users", "Felhasználók", 470, 560],
  ["conversations", "Beszélgetések", 470, 560],
  ["login", "Belépés", 320, 320],
] as const

const listAtRest = { clientHeight: 632, scrollHeight: 6795, scrollTop: 0 } as const
const detailViewport = {
  element: "div[scroll-area-viewport]",
  bounds: { x: 540.140625, y: 252, width: 504.296875, height: 632 },
  scrollLeft: 0,
  scrollHeight: 842,
  clientHeight: 632,
} as const
const focusAfterNoteSave = "body"
const confirmationBaseline: EditorGeometry = {
  focus: "button Mégse",
  detail: { x: 540.140625, y: 42, width: 504.296875, height: 842.25 },
  frame: { x: 544.140625, y: 46, width: 488.296875, height: 834.25 },
  picture: { x: 544.140625, y: 82, width: 390, height: 472 },
  wholeNote: { x: 544.140625, y: 747.25, width: 488.296875, height: 64 },
  wholeNoteButton: { x: 544.140625, y: 848.25, width: 154.953125, height: 32 },
  ancestors: [{ ...detailViewport, scrollTop: 210 }],
  list: listAtRest,
}
const beforeRevealBaseline: EditorGeometry = { ...confirmationBaseline, focus: focusAfterNoteSave }
const afterRevealBaseline: EditorGeometry = {
  focus: focusAfterNoteSave,
  detail: { x: 540.140625, y: 46, width: 504.296875, height: 842.25 },
  frame: { x: 544.140625, y: 50, width: 488.296875, height: 834.25 },
  picture: { x: 544.140625, y: 86, width: 390, height: 472 },
  wholeNote: { x: 544.140625, y: 751.25, width: 488.296875, height: 64 },
  wholeNoteButton: { x: 544.140625, y: 852.25, width: 154.953125, height: 32 },
  ancestors: [{ ...detailViewport, scrollTop: 206 }],
  list: listAtRest,
}
const firstOpenHeading = "Termék szerkesztése · 390 px"
const markNote = "A Leírás mező túl széles."
const circleNote = "A Mentés gomb mobilon lelóg."
const wholeNote = "A mezők közti köz mobilon túl nagy."

async function approveFrame(deskUrl: string, reviewId: string, frameId: string): Promise<void> {
  const response = await fetch(
    `${deskUrl}${reviewsRoutes.setFrameResult.replace(":reviewId", encodeURIComponent(reviewId)).replace(":frameId", encodeURIComponent(frameId))}`,
    { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ verdict: "ok" }) }
  )
  const body = await response.text()
  if (!response.ok) throw new Error(`frame approval refused: ${String(response.status)} ${body}`)
}

async function seedAdminBatch(page: Page, deskUrl: string): Promise<string> {
  const frames = adminPages.flatMap(([slug, name, mobileHeight, desktopHeight]) => [
    { id: `f-${slug}-390`, page: name, width: 390, height: mobileHeight },
    { id: `f-${slug}-1440`, page: name, width: 1440, height: desktopHeight },
  ])
  const files: UploadFile[] = []
  for (const [index, frame] of frames.entries()) {
    files.push(file(`${frame.id}.png`, await solidPng(page, frame.width, frame.height, index * 14), "image/png"))
  }
  const { reviewId } = await uploadReview(deskUrl, {
    sessionId: "s-w22",
    title: "Admin oldalak: 13 oldal két szélességben",
    question: "Rendben vannak az admin oldalak mobilon és asztali szélességen?",
    kind: "batch",
    issueKey: "SHOP-104",
    page: "Admin oldalak",
    tags: ["admin", "képcsoport"],
    frames: frames.map(({ id, page: name, width }) => ({ id, page: name, image: { path: `${id}.png`, width, commit: "a1b2c3d" } })),
    markers: [{
      n: 1,
      author: "agent",
      frameId: "f-dashboard-390",
      x: 20 / 390,
      y: 195 / 470,
      w: 350 / 390,
      h: 250 / 470,
      note: "Nézd meg a heti oszlopdiagramot a mobil vezérlőpulton.",
    }],
  }, files, issueClock)
  for (const frame of frames.slice(0, 4)) await approveFrame(deskUrl, reviewId, frame.id)
  const stored = (await readDeskReviews(deskUrl)).find((review) => review.id === reviewId)
  if (stored?.kind !== "batch") throw new Error("The stored batch is missing")
  expect(stored.frames.filter((frame) => frame.verdict === "ok").map((frame) => frame.id)).toEqual(
    frames.slice(0, 4).map((frame) => frame.id)
  )
  return reviewId
}

test("updates the batch side panel scrollbar after delayed reviewed thumbnails decode without interaction", async ({ deskUrl, page }) => {
  const reviewId = await seedAdminBatch(page, deskUrl)
  const held = await holdMedia(page, deskUrl, reviewId)
  try {
    await page.goto(`${deskUrl}/?review=${encodeURIComponent(reviewId)}`, { waitUntil: "domcontentloaded" })
    const reviewed = page.getByRole("heading", { name: "Átnézett képek (4)" })
    await expect(reviewed).toBeVisible()
    const thumbnails = page.getByRole("region", { name: "Átnézett képek (4)" }).locator("img")
    await expect(thumbnails).toHaveCount(4)
    await held.first
    expect(held.urls.size, "held image requests").toBeGreaterThan(0)
    const viewport = reviewed.locator("xpath=ancestor::*[@data-slot='scroll-area-viewport'][1]")
    await settle(viewport)
    const initial = await readScroll(viewport)
    expect(initial.clientHeight, "panel height before the thumbnails").toBeGreaterThan(0)
    expect(initial.scrollTop).toBe(0)
    held.release()
    const settled = await expectGrowthToReachTheScrollbar(thumbnails, viewport, initial, 4)
    expect(settled.scrollHeight, "panel content after the thumbnails").toBeGreaterThan(initial.scrollHeight)
  } finally {
    held.release()
  }
})

function longText(line: string, count: number, separator: string): string {
  return Array.from({ length: count }, (_, index) => `${String(index + 1)}. ${line}`).join(separator)
}

async function expectContentGrowthOnTheScrollbar(viewport: Locator, initial: ScrollState): Promise<void> {
  expect(await rendered(viewport, async () => scrollProblems(await readScroll(viewport), initial), matches([])), "scrollbar after the content grew")
    .toEqual([])
}

test("updates the queue preview scrollbar after a live comment grows it without interaction", async ({ deskUrl, page }) => {
  const { meta } = textItem({ title: "Hosszú előnézet", question: longText("sor, amely kitölti az előnézetet.", 60, " ") })
  const { reviewId } = await uploadReview(deskUrl, meta, [], issueClock)
  await openDeskPage(page, deskUrl, deskConditions)
  await waitForInboxRows(page, [reviewId])
  const viewport = page.getByRole("region", { name: "Előnézet" }).locator(':scope > [data-slot="scroll-area-viewport"]')
  await expect(viewport.getByRole("heading", { name: "Hosszú előnézet" })).toBeVisible()
  await settle(viewport)
  const initial = await readScroll(viewport)
  expect(initial.clientHeight, "preview height before the comment").toBeGreaterThan(0)
  expect(initial.scrollTop).toBe(0)
  await postComment(deskUrl, reviewId, longText("megjegyzéssor.", 30, "\n"), "2026-12-11T19:05:00.000Z")
  await expect(viewport.getByRole("heading", { name: "Legutóbbi megjegyzés" })).toBeVisible()
  await expectContentGrowthOnTheScrollbar(viewport, initial)
})

test("updates the decision sheet scrollbar after a delayed archived picture decodes without interaction", async ({ deskUrl, page }) => {
  const [before, after] = await Promise.all([solidPng(page, 390, 1800, 20), solidPng(page, 390, 1800, 200)])
  const item = await pairItem({ title: "Magas döntés", question: "Rendben van a magas kép?" })
  const { reviewId } = await uploadReview(
    deskUrl,
    item.meta,
    [file("elotte.png", before, "image/png"), file("utana.png", after, "image/png")],
    issueClock
  )
  const note = longText("döntési megjegyzéssor.", 40, "\n")
  const decision = await postDecision(deskUrl, reviewId, { outcome: "rejected", note }, "2026-12-11T19:10:00.000Z")
  const { round } = await readDecisionDetail(deskUrl, decision.id)
  const held = await holdImages(page, deskUrl, (round.sides ?? []).flatMap((side) => side.shots))
  try {
    await page.goto(`${deskUrl}/?screen=decisions`, { waitUntil: "domcontentloaded" })
    await waitForDecisionRows(page, [decision.id])
    await page.getByRole("button", { name: `${decision.id} részletei` }).click()
    const viewport = page.getByRole("dialog").locator('[data-slot="scroll-area-viewport"]')
    const picture = viewport.locator("img")
    await expect(picture).toHaveCount(1)
    await held.first
    expect(held.urls.size, "held picture requests").toBe(1)
    await settle(viewport)
    const initial = await readScroll(viewport)
    expect(initial.clientHeight, "sheet height before the picture").toBeGreaterThan(0)
    expect(initial.scrollTop).toBe(0)
    held.release()
    await expectGrowthToReachTheScrollbar(picture, viewport, initial, 1)
  } finally {
    held.release()
  }
})

async function postMark(deskUrl: string, reviewId: string, mark: Readonly<Record<string, unknown>>): Promise<void> {
  const response = await fetch(`${deskUrl}${reviewsRoutes.saveMark.replace(":reviewId", encodeURIComponent(reviewId))}`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-review-desk": "1" },
    body: JSON.stringify(mark),
  })
  const body = await response.text()
  if (!response.ok) throw new Error(`mark refused: ${String(response.status)} ${body}`)
}

async function postHtmlMark(deskUrl: string, reviewId: string, note: string): Promise<void> {
  const picture = `data:image/png;base64,${Buffer.from(await png(390, 90)).toString("base64")}`
  await postMark(deskUrl, reviewId, {
    kind: "html",
    author: "user",
    sideId: "a",
    width: 390,
    x: 0,
    y: 0,
    w: 1,
    h: 1,
    anchor: { selector: "h1", text: "" },
    picture: { src: picture, width: 390, height: 234, x: 0, y: 0, w: 1, h: 1 },
    note,
  })
}

test("keeps the HTML mark list scrollbar accurate when the list mounts and grows without interaction", async ({ deskUrl, page }) => {
  const html = archiveHtmlItem(1)
  const markers = Array.from({ length: 8 }, (_, index) => ({
    n: index + 1,
    author: "agent" as const,
    sideId: "a" as const,
    width: 390,
    x: 0,
    y: 0,
    w: 1,
    h: 1,
    anchor: { selector: "h1", text: "" },
    note: `${String(index + 1)}. agentjelölés hosszabb megjegyzéssel, hogy a lista kitöltse a panelt.`,
  }))
  const { reviewId } = await uploadReview(deskUrl, { ...html.meta, markers }, html.files, issueClock)
  await page.goto(`${deskUrl}/?review=${encodeURIComponent(reviewId)}`)
  const heading = page.getByRole("heading", { name: "Jelölések" })
  await expect(heading).toBeVisible()
  const viewport = heading.locator("xpath=ancestor::*[@data-slot='scroll-area-viewport'][1]")
  await settle(viewport)
  const initial = await readScroll(viewport)
  expect(initial.scrollHeight, "mark list content on mount").toBeGreaterThan(initial.clientHeight)
  expect(thumbProblems(initial), "mark list scrollbar on mount").toEqual([])
  const note = longText("élő jelölés sora.", 12, " ")
  await postHtmlMark(deskUrl, reviewId, note)
  await expect(viewport.getByText(note, { exact: true })).toBeVisible()
  await expectContentGrowthOnTheScrollbar(viewport, initial)
})

for (const [name, size, position] of [
  ["viewer", defaults.browser.viewport, "1"],
  ["narrow shell", { width: suite.mobileWidth, height: suite.mobileHeight }, "last()"],
] as const) {
  test(`updates the ${name} scrollbar after a live mark grows the pair page without interaction`, async ({ deskUrl, page }) => {
    await page.setViewportSize(size)
    const item = await pairItem({ title: "Élő jelölések", question: "Látszik a görgetősáv?" })
    const { reviewId } = await uploadReview(deskUrl, item.meta, item.files, issueClock)
    await page.goto(`${deskUrl}/?review=${encodeURIComponent(reviewId)}`)
    const images = page.getByTestId("image-shot")
    await expect(images).toHaveCount(2)
    await expectDecoded(images, 2)
    const viewport = page.getByTestId("image-views").locator(`xpath=ancestor::*[@data-slot='scroll-area-viewport'][${position}]`)
    await settle(viewport)
    const initial = await readScroll(viewport)
    expect(initial.scrollTop).toBe(0)
    const note = longText("élő jelölés sora.", 200, " ")
    await postMark(deskUrl, reviewId, { kind: "before-after", author: "user", sideId: "a", width: 390, x: 0.1, y: 0.1, w: 0.5, h: 0.5, note })
    await expect(viewport.getByText(note, { exact: true })).toBeVisible()
    await expectContentGrowthOnTheScrollbar(viewport, initial)
  })
}

function editorParts(page: Page) {
  const detail = page.locator("[data-batch-detail]")
  return {
    detail,
    frame: detail.locator("[data-frame-id]"),
    heading: detail.locator("h2").first(),
    picture: detail.getByRole("img").first(),
    image: detail.locator("img").first(),
    mark: detail.getByRole("textbox", { name: "Mit látsz itt?" }),
    whole: detail.getByRole("textbox", { name: "Megjegyzés az egész képhez" }),
    saveWhole: detail.getByRole("button", { name: "Megjegyzés mentése" }),
    wholeButton: detail.locator("button", { hasText: "Megjegyzés mentése" }),
    save: detail.getByRole("button", { name: "Mentés", exact: true }),
    approve: detail.getByRole("button", { name: "Rendben A" }),
    colors: detail.getByRole("group", { name: "A jelölés színe" }),
    reviewed: page.getByRole("heading", { name: /^Átnézett képek \(/ }),
    list: page.locator(batchViewportSelector),
  }
}

async function openAdminBatch(page: Page, deskUrl: string): Promise<ReturnType<typeof editorParts>> {
  const reviewId = await seedAdminBatch(page, deskUrl)
  await page.emulateMedia({ colorScheme: defaults.rendering.colorScheme })
  await page.goto(`${deskUrl}/?review=${encodeURIComponent(reviewId)}`)
  const ui = editorParts(page)
  await expect(ui.frame).toHaveAttribute("data-frame-id", "f-product-edit-390")
  await expect(ui.heading).toHaveText(firstOpenHeading)
  await decodeAll(page.locator("img"))
  await settle(ui.list)
  await expect(page.locator("html")).toHaveAttribute("data-theme", "eggproject")
  await expect(ui.wholeButton).toHaveCSS("font-family", /^Roboto,/u)
  await readEditor(page, "initial")
  return ui
}

async function drawRectangle(
  page: Page,
  picture: Locator,
  start: { readonly x: number; readonly y: number },
  end: { readonly x: number; readonly y: number }
): Promise<void> {
  await picture.scrollIntoViewIfNeeded()
  const bounds = await picture.boundingBox()
  if (bounds === null) throw new Error("The picture has no bounds")
  await page.mouse.move(bounds.x + bounds.width * start.x, bounds.y + bounds.height * start.y)
  await page.mouse.down()
  try {
    await page.mouse.move(bounds.x + bounds.width * end.x, bounds.y + bounds.height * end.y, { steps: defaults.scenarios.dragSteps })
  } finally {
    await page.mouse.up()
  }
}

async function saveMark(
  page: Page,
  ui: ReturnType<typeof editorParts>,
  note: string,
  start: { readonly x: number; readonly y: number },
  end: { readonly x: number; readonly y: number }
): Promise<void> {
  await drawRectangle(page, ui.picture, start, end)
  await ui.mark.fill(note)
  await ui.save.click()
  await expect(ui.detail).toBeFocused()
}

async function saveWholeNote(page: Page, ui: ReturnType<typeof editorParts>, note: string): Promise<void> {
  await ui.whole.fill(note)
  await ui.saveWhole.click()
  await expect(ui.saveWhole).toBeDisabled()
  await expect(ui.approve).toBeEnabled()
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true)
}

async function readEditor(page: Page, stage: string): Promise<EditorGeometry> {
  const ui = editorParts(page)
  const box = async (target: Locator): Promise<Box> => {
    const bounds = await target.boundingBox()
    if (bounds === null) throw new Error("A measured element has no bounds")
    return bounds
  }
  const focus = await page.evaluate(() => {
    const active = document.activeElement
    if (active === null) return "none"
    if (active === document.body) return "body"
    return `${active.tagName.toLowerCase()} ${active.getAttribute("aria-label") ?? active.textContent.trim()}`
  })
  const list = await readScroll(ui.list)
  const active = ui.list.locator('[data-slot="card"]:has([aria-current="true"])')
  const { right, outline } = await active.evaluate(card => ({
    right: card.getBoundingClientRect().right,
    outline: Number.parseFloat(getComputedStyle(card).outlineWidth),
  }))
  if (!list.track) throw new Error("Missing frame list scrollbar")
  expect(outline, "active card outline").toBe(2)
  expect(right + outline, "active card clears the scrollbar").toBeLessThan(list.track.x)
  const ancestors = await ui.wholeButton.evaluate((button) => {
    const image = button.closest("[data-batch-detail]")?.querySelector("img")
    if (!image) throw new Error("Missing editor image")
    const parents = new Set<HTMLElement>()
    for (const element of [button, image]) {
      for (let node = element.parentElement; node !== null; node = node.parentElement) parents.add(node)
    }
    const offsets: ScrollOffset[] = []
    for (const node of parents) {
      if (node.scrollTop === 0 && node.scrollLeft === 0 && node.scrollHeight <= node.clientHeight && node.scrollWidth <= node.clientWidth) continue
      const slot = node.getAttribute("data-slot")
      const { x, y, width, height } = node.getBoundingClientRect()
      offsets.push({
        bounds: { x, y, width, height },
        element: `${node.tagName.toLowerCase()}${slot === null ? "" : `[${slot}]`}`,
        scrollTop: node.scrollTop,
        scrollLeft: node.scrollLeft,
        scrollHeight: node.scrollHeight,
        clientHeight: node.clientHeight,
      })
    }
    return offsets
  })
  const geometry = {
    focus,
    detail: await box(ui.detail),
    frame: await box(ui.frame),
    picture: await box(ui.image),
    wholeNote: await box(ui.detail.getByLabel("Megjegyzés az egész képhez")),
    wholeNoteButton: await box(ui.wholeButton),
    ancestors,
    list: { clientHeight: list.clientHeight, scrollHeight: list.scrollHeight, scrollTop: list.scrollTop },
  }
  await test.info().attach(stage, { body: JSON.stringify(geometry), contentType: "application/json" })
  return geometry
}

test("preserves batch confirmation geometry and final scroll position", async ({ deskUrl, page }) => {
  const ui = await openAdminBatch(page, deskUrl)
  await page.keyboard.press("x")
  await saveMark(page, ui, markNote, { x: 0.1, y: 0.55 }, { x: 0.9, y: 0.75 })
  await saveWholeNote(page, ui, wholeNote)
  await ui.detail.focus()
  await page.keyboard.press("a")
  const dialog = page.getByRole("alertdialog", { name: "Törlöd a kép megjegyzését és 1 jelölését?" })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByText("A kép „Rendben” jelzést kap. Az agent jelölései megmaradnak.")).toBeVisible()
  await expect(dialog.getByRole("button", { name: "Mégse", exact: true })).toBeVisible()
  await expect(dialog.getByRole("button", { name: "Törlöm", exact: true })).toBeVisible()
  await settle(ui.wholeButton)
  expect(await readEditor(page, "confirmation")).toEqual(confirmationBaseline)
  expect(await rendered(page, async () => thumbProblems(await readScroll(ui.list)), matches([])), "list scrollbar").toEqual([])
  await writeEvidence(page, "sorozat-rendben-kerdes.png")
})

test("preserves reviewed batch editor geometry when revealing the whole-picture comment", async ({ deskUrl, page }) => {
  const ui = await openAdminBatch(page, deskUrl)
  await page.keyboard.press("x")
  const green = ui.colors.getByRole("button", { name: "Zöld" })
  const color = await green.locator("span").evaluate((node) => getComputedStyle(node).backgroundColor)
  await green.click()
  await ui.detail.getByRole("button", { name: "Kör" }).click()
  await saveMark(page, ui, circleNote, { x: 0.15, y: 0.5 }, { x: 0.85, y: 0.8 })
  await saveWholeNote(page, ui, wholeNote)
  await settle(ui.wholeButton)
  expect(await readEditor(page, "before reveal")).toEqual(beforeRevealBaseline)
  await ui.saveWhole.evaluate((button) => {
    button.scrollIntoView({ block: "end" })
  })
  await settle(ui.wholeButton)
  expect(await readEditor(page, "after reveal")).toEqual(afterRevealBaseline)
  expect(await rendered(page, async () => thumbProblems(await readScroll(ui.list)), matches([])), "list scrollbar").toEqual([])
  await expect(ui.reviewed).toHaveText("Átnézett képek (5)")
  const marker = ui.detail.getByRole("button", { name: "2. jelölés, Termék szerkesztése, 390 px" })
  await expect(marker).toBeVisible()
  await expect(marker).toHaveCSS("border-top-left-radius", "50%")
  await expect(marker).toHaveCSS("outline-color", color)
  await expect(ui.whole).toBeInViewport({ ratio: 1 })
  await expect(ui.detail.getByText(circleNote, { exact: true })).toBeVisible()
  await expect(ui.whole).toHaveValue(wholeNote)
  await writeEvidence(page, "sorozat-atnezett.png")
})
