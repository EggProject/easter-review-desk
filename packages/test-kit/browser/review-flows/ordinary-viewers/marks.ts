import { rendered } from "@easter-review-desk/browser-harness/browser/rendered"
import { flows, scale } from "@easter-review-desk/test-fixtures/browser/review-flows/config"
import { Struct } from "effect"
import { expect, type Browser, type Locator, type Page } from "@playwright/test"
import { pinTheme } from "@easter-review-desk/browser-harness/browser/pinned-theme"
import type { Marker } from "@easter-review-desk/domain-schemas/mark"
import { decision, lifecycle, persistence } from "@easter-review-desk/test-fixtures/review-flows/ordinary-viewers/marks"
import { agentMarkers, seedViewers, viewerUploads } from "@easter-review-desk/test-fixtures/review-flows/ordinary-viewers/uploads"
import { queue } from "@easter-review-desk/test-fixtures/review-flows/shell-navigation/queue"
import { samples } from "@easter-review-desk/test-fixtures/review-flows/shell-navigation/uploads"
import * as golden from "../../../goldens/review-flows/ordinary-viewers/marks.ts"
import { postDecision, readDeskReviews } from "@easter-review-desk/test-fixtures/browser/app-routes/api"
import { selectPassage } from "../../server-mark-reload/gestures.ts"
import { openProduct } from "./scenes.ts"

interface Fixtures {
  readonly page: Page
  readonly browser: Browser
  readonly deskUrl: string
}

type Shape = keyof typeof golden.looks
type Look = typeof golden.looks[Shape]

interface Point { readonly x: number; readonly y: number }
interface Rect { readonly x: number; readonly y: number; readonly w: number; readonly h: number }

/** One medium of the mark lifecycle: where its marks are listed and drawn, and how a new one is made. */
interface Medium {
  readonly list: Locator
  /** What the person sees of every mark, one entry per mark, so a removal shows as a missing entry. */
  readonly visuals: () => Promise<string[]>
  readonly create: (note: string, shape?: Shape) => Promise<Partial<Marker>>
  readonly frame?: (n: number) => Locator
  readonly afterEdit?: (mark: Marker, look: Look) => Promise<void>
}

const markWrite = /^\/api\/reviews\/[^/]+\/markers(\/[^/]+)?$/u
const frames = '[class*="outline-mark-"][style]:not([data-mark-draft]):not([data-mark-preview])'
const view = { viewport: queue.viewport, deviceScaleFactor: scale, colorScheme: queue.colorScheme } as const

/** The user mark that a save added: exactly one record whose ID was unknown before, and owned by the user. */
export function newUserMark(before: readonly Marker[], after: readonly Marker[]): Marker {
  const known = new Set(before.map(({ id }) => id))
  const added = after.filter(({ id }) => !known.has(id))
  const [mark] = added
  if (added.length !== 1 || mark === undefined) throw new Error(`Expected one new record, found ${String(added.length)}`)
  if (mark.author !== "user") throw new Error(`The new record ${mark.id} belongs to ${mark.author}`)
  if (!mark.id || after.length !== before.length + 1) throw new Error("Invalid new mark identity or count")
  return mark
}

/** Every agent record is still stored exactly as seeded, with its persisted ID. */
export function agentsUnchanged(seeded: readonly Marker[], after: readonly Marker[]) {
  const stored = after.filter(({ author }) => author === "agent")
  if (JSON.stringify(stored) !== JSON.stringify(seeded)) {
    throw new Error(`Agent records changed: ${JSON.stringify(stored)}`)
  }
}

export function removed(after: readonly Marker[], id: string) {
  if (after.some((mark) => mark.id === id)) throw new Error(`The deleted mark ${id} is still stored`)
}

let built: ReturnType<typeof buildUploads> | undefined
async function buildUploads() {
  const snapshot = await samples()
  return { snapshot, uploads: await viewerUploads(snapshot.reviews) }
}

async function markersOf(deskUrl: string, id: string) {
  const review = (await readDeskReviews(deskUrl)).find((candidate) => candidate.id === id)
  if (!review) throw new Error(`Missing review ${id}`)
  return review.markers
}

/** Seeds one prototype sample with its agent marks and proves they are stored before anything is drawn. */
async function seed(deskUrl: string, sample: string) {
  built ??= buildUploads()
  const { snapshot, uploads } = await built
  const review = snapshot.reviews.find(({ id }) => id === sample)
  if (!review) throw new Error(`Missing sample ${sample}`)
  const ids = await seedViewers(deskUrl, uploads.filter((upload) => upload.review.id === sample), [])
  const id = ids.get(sample)
  if (id === undefined) throw new Error(`No saved review for ${sample}`)
  const agents = await markersOf(deskUrl, id)
  expect(agents.map((mark) => Struct.omit(mark, ["id"]))).toEqual(agentMarkers(review.markers))
  expect(agents.length).toBeGreaterThan(0)
  expect(agents.every(({ id }) => id.length > 0)).toBe(true)
  expect(new Set(agents.map((mark) => mark.id)).size).toBe(agents.length)
  return { id, review, agents }
}

async function saving(page: Page, method: string, action: () => Promise<void>) {
  const [response] = await Promise.all([
    page.waitForResponse((answer) =>
      answer.request().method() === method && markWrite.test(new URL(answer.url()).pathname)),
    action(),
  ])
  expect(response.ok(), await response.text()).toBe(true)
}

/** Native dialogs are counted, and the product's own confirmation would be an alertdialog. */
async function watchDialogs(page: Page) {
  const seen: string[] = []
  page.on("dialog", (dialog) => {
    seen.push(dialog.message())
    void dialog.dismiss()
  })
  const prompts = await page.evaluateHandle(() => {
    const selector = '[role="alertdialog"], [role="dialog"], dialog'
    let count = 0
    const observer = new MutationObserver((changes) => {
      for (const change of changes) {
        for (const node of change.addedNodes) {
          if (node instanceof Element && (node.matches(selector) || node.querySelector(selector))) count++
        }
      }
    })
    observer.observe(document.body, { childList: true, subtree: true })
    return () => { observer.disconnect(); return count }
  })
  return async () => {
    expect(await prompts.evaluate((stop) => stop())).toBe(0)
    expect(seen).toEqual([])
  }
}

/**
 * Drags on the drawing surface between whole CSS pixels, so the float32 pointer coordinates equal the
 * integers sent, and returns the rectangle those coordinates give on the measured surface.
 */
async function drawOn(page: Page, scope: Locator, from: Point, to: Point): Promise<Rect> {
  const surface = scope.locator('[aria-hidden="true"].cursor-crosshair')
  await expect(surface).toHaveCount(1)
  const box = await surface.evaluate((node) => {
    const { left, top, width, height } = node.getBoundingClientRect()
    return { left, top, width, height }
  })
  const pixel = (point: Point) => ({
    x: Math.fround(Math.round(box.left + box.width * point.x)),
    y: Math.fround(Math.round(box.top + box.height * point.y)),
  })
  const start = pixel(from)
  const end = pixel(to)
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(end.x, end.y, { steps: flows.steps.mark })
  await page.mouse.up()
  const x = (start.x - box.left) / box.width
  const y = (start.y - box.top) / box.height
  return { x, y, w: (end.x - box.left) / box.width - x, h: (end.y - box.top) / box.height - y }
}

function numberedFrame(scope: Locator, n: number) {
  return scope.locator(frames).filter({ hasText: new RegExp(`^${String(n)}$`, "u") })
}

function styles(scope: Locator) {
  return scope.locator(frames).evaluateAll((nodes) =>
    nodes.map((node) => node.getAttribute("style") ?? "").sort())
}

async function selectLook(scope: Locator, shape: Shape) {
  const [color, form] = shape === "ellipse" ? ["Zöld", "Kör"] : ["Kék", "Téglalap"]
  await scope.getByRole("button", { name: color, exact: true }).click()
  await scope.getByRole("button", { name: form, exact: true }).click()
}

async function fillAndSave(page: Page, scope: Locator, label: string, note: string, shape?: Shape) {
  if (shape === "ellipse") await selectLook(scope, shape)
  await scope.getByRole("textbox", { name: label, exact: true }).fill(note)
  await saving(page, "POST", () => scope.getByRole("button", { name: "Mentés", exact: true }).click())
}

interface Drag { readonly from: Point; readonly to: Point }

function imageMedium(page: Page, drag: Drag): Medium {
  const frame = page.getByTestId("image-shot-frame").filter({ has: page.locator(`[data-side="${golden.targets.image.sideId}"]`) })
  return {
    list: page.getByRole("region", { name: "Jelölések", exact: true }),
    visuals: () => styles(frame),
    frame: (n) => numberedFrame(frame, n),
    async create(note, shape) {
      await page.getByRole("button", { name: "Jelölés rajzolása", exact: true }).click()
      const rect = await drawOn(page, frame, drag.from, drag.to)
      await fillAndSave(page, page.locator("body"), "Mit látsz itt?", note, shape)
      return { ...rect, ...golden.targets.image }
    },
  }
}

function variantMedium(page: Page, option: string, drag: Drag): Medium {
  const dialog = page.getByRole("dialog")
  const card = page.locator('[data-slot="card"]').filter({ has: page.locator(`img[alt="${option}"]`) })
  return {
    list: dialog.getByRole("region", { name: "Jelölések", exact: true }),
    visuals: () => styles(card),
    frame: (n) => numberedFrame(card, n),
    async afterEdit(mark, look) {
      const toggle = dialog.getByRole("button", { name: "Jelölés rajzolása", exact: true })
      await toggle.click()
      await expectFrame(numberedFrame(dialog, mark.n), look)
      await toggle.click()
    },
    async create(note, shape) {
      await dialog.getByRole("button", { name: "Jelölés rajzolása", exact: true }).click()
      const rect = await drawOn(page, dialog, drag.from, drag.to)
      await fillAndSave(page, dialog, "Mit látsz itt?", note, shape)
      return { ...rect, ...golden.targets.variant }
    },
  }
}

function textMedium(page: Page, quote: keyof typeof golden.passages): Medium {
  const passage = page.locator('[data-text-side="after"]')
  const expected = golden.passages[quote]
  return {
    list: page.getByRole("region", { name: "Jelölések", exact: true }),
    visuals: () => passage.locator("mark").evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-mark-ids") ?? "")),
    async create(note) {
      await selectPassage(page, passage, expected.start, expected.end)
      const mark = page.getByRole("button", { name: /^Megjelölés/u })
      await expect(mark).toHaveAttribute("data-passage-quote", expected.quote)
      await mark.click()
      await fillAndSave(page, page.getByTestId("text-mark-form"), "Mit látsz itt?", note)
      return { ...golden.noFrame, passage: { ...expected } }
    },
  }
}

async function pauseAt(page: Page, time: number) {
  const video = page.locator("[data-video-stage] video")
  expect(await rendered(page, () => video.evaluate((element: HTMLVideoElement) => element.readyState), value => value >= 2)).toBeGreaterThanOrEqual(2)
  await video.evaluate(async (element: HTMLVideoElement, seconds) => {
    element.pause()
    const seeked = new Promise((resolve) => { element.addEventListener("seeked", resolve, { once: true }) })
    element.currentTime = seconds
    await seeked
  }, time)
  return video
}

function videoMedium(page: Page, time: number, drag: Drag): Medium {
  const stage = page.locator("[data-video-stage]")
  return {
    list: page.getByRole("region", { name: "Jelölések", exact: true }),
    visuals: () => styles(stage),
    frame: (n) => numberedFrame(stage, n),
    async afterEdit(mark, look) {
      const video = stage.locator("video")
      const presented = await video.evaluate((element: HTMLVideoElement, saved) => {
        element.pause()
        return new Promise<number>((resolve) => {
          element.requestVideoFrameCallback((_, frame) => { resolve(frame.mediaTime) })
          element.currentTime = saved + 2.5 / 24
        })
      }, time)
      expect(presented).toBe(1.583333)
      await expect(stage.locator(frames)).toHaveCount(0)
      await pauseAt(page, time)
      await expectFrame(numberedFrame(stage, mark.n), look)
    },
    async create(note, shape) {
      const video = await pauseAt(page, time)
      await page.getByRole("button", { name: "Jelölés ide", exact: true }).click()
      expect(await video.evaluate((element: HTMLVideoElement) => element.paused)).toBe(true)
      const rect = await drawOn(page, stage, drag.from, drag.to)
      await fillAndSave(page, page.locator("body"), "Mit látsz ennél a pillanatnál?", note, shape)
      return { ...rect, time }
    },
  }
}

async function expectOwnership(medium: Medium, agents: readonly Marker[], own: Marker) {
  for (const agent of agents) {
    const row = medium.list.getByRole("listitem").filter({ hasText: agent.note })
    await expect(row).toHaveCount(1)
    await expect(row.getByRole("button", { name: /szerkesztése|törlése/u })).toHaveCount(0)
  }
  const row = medium.list.getByRole("listitem").filter({ hasText: own.note })
  await expect(row).toHaveCount(1)
  await expect(row.getByRole("button", { name: `${String(own.n)}. jelölés szerkesztése`, exact: true })).toBeVisible()
  await expect(row.getByRole("button", { name: `${String(own.n)}. jelölés törlése`, exact: true })).toBeVisible()
}

async function expectFrame(frame: Locator, look: Look) {
  await expect(frame).toBeVisible()
  await expect(frame).toContainClass(`outline-mark-${look.color}`)
  await expect(frame).toHaveCSS("border-radius", look.shape === "ellipse" ? "50%" : "0px")
}

function checkSaved(agents: readonly Marker[], stored: readonly Marker[], target: Partial<Marker>, note: string, shape: Shape = "rect") {
  const mark = newUserMark(agents, stored)
  agentsUnchanged(agents, stored)
  const picture = target.sideId || target.optionId ? {
    picture: { src: expect.stringMatching(/^\/api\/media\/.+/u), width: expect.any(Number), height: expect.any(Number), ...golden.fullCrop },
  } : {}
  expect(mark).toStrictEqual({
    id: mark.id, n: Math.max(...agents.map(({ n }) => n)) + 1, author: "user", note, ...target,
    ...(target.w ? golden.looks[shape] : {}), ...picture,
  })
  return mark
}

/** Create, edit and delete one own mark, comparing every stored record after each step. */
async function runLifecycle(page: Page, deskUrl: string, id: string, agents: readonly Marker[], medium: Medium,
  notes: { readonly created: string; readonly edited: string }, shape: Shape = "rect") {
  const next = shape === "ellipse" ? "rect" : "ellipse"
  await expect(medium.list.getByRole("listitem")).toHaveCount(agents.length)
  const empty = await medium.visuals()

  const target = await medium.create(notes.created, shape)
  const created = checkSaved(agents, await markersOf(deskUrl, id), target, notes.created, shape)
  if (medium.frame) await expectFrame(medium.frame(created.n), golden.looks[shape])
  else await expect(page.locator(`mark[data-mark-ids~="${created.id}"]`)).toHaveText(golden.passages[lifecycle.text.quote].quote)
  expect(await rendered(page, medium.visuals, value => value.length === empty.length + 1)).toHaveLength(empty.length + 1)
  await expectOwnership(medium, agents, created)

  await medium.list.getByRole("button", { name: `${String(created.n)}. jelölés szerkesztése`, exact: true }).click()
  const editor = medium.list.getByRole("textbox", { name: `A ${String(created.n)}. jelölés szövege`, exact: true })
  await editor.fill(notes.edited)
  if (medium.frame) await selectLook(medium.list, next)
  await saving(page, "PATCH", () => medium.list.getByRole("button", { name: "Mentés", exact: true }).click())
  const edited = { ...created, note: notes.edited, ...(medium.frame ? golden.looks[next] : {}) }
  const stored = await markersOf(deskUrl, id)
  agentsUnchanged(agents, stored)
  expect(stored).toStrictEqual([...agents, edited])
  await expectOwnership(medium, agents, edited)
  if (medium.frame) await expectFrame(medium.frame(created.n), golden.looks[next])
  await medium.afterEdit?.(edited, golden.looks[next])

  const noDialogs = await watchDialogs(page)
  await saving(page, "DELETE", () =>
    medium.list.getByRole("button", { name: `${String(created.n)}. jelölés törlése`, exact: true }).click())
  await expect(medium.list.getByRole("listitem").filter({ hasText: notes.edited })).toHaveCount(0)
  expect(await medium.visuals()).toEqual(empty)
  await expect(page.getByRole("alertdialog")).toHaveCount(0)
  await noDialogs()
  const after = await markersOf(deskUrl, id)
  removed(after, created.id)
  agentsUnchanged(agents, after)
  expect(after).toStrictEqual(agents)
}

export async function imageLifecycle({ page, deskUrl }: Fixtures, shape: Shape = "rect") {
  const { id, agents } = await seed(deskUrl, lifecycle.image.sample)
  await openProduct(page, deskUrl, id)
  await runLifecycle(page, deskUrl, id, agents, imageMedium(page, lifecycle.image.drag), lifecycle.image, shape)
}

export async function variantLifecycle({ page, deskUrl }: Fixtures, shape: Shape = "rect") {
  const { id, agents } = await seed(deskUrl, lifecycle.variant.sample)
  await openProduct(page, deskUrl, id)
  await page.getByRole("button", { name: `${lifecycle.variant.option} nagyítása`, exact: true }).click()
  await runLifecycle(page, deskUrl, id, agents, variantMedium(page, lifecycle.variant.option, lifecycle.variant.drag), lifecycle.variant, shape)
}

export async function textLifecycle({ page, deskUrl }: Fixtures) {
  const { id, agents, review } = await seed(deskUrl, lifecycle.text.sample)
  const passage = golden.passages[lifecycle.text.quote]
  if (review.kind !== "text") throw new Error("Expected a text sample")
  expect(review.after.text.slice(passage.start, passage.end)).toBe(passage.quote)
  expect(agents.some((mark) => mark.passage && mark.passage.start < passage.end && passage.start < mark.passage.end)).toBe(false)
  await openProduct(page, deskUrl, id)
  await runLifecycle(page, deskUrl, id, agents, textMedium(page, lifecycle.text.quote), lifecycle.text)
}

export async function videoLifecycle({ page, deskUrl }: Fixtures, shape: Shape = "rect") {
  const { id, agents } = await seed(deskUrl, lifecycle.video.sample)
  await openProduct(page, deskUrl, id)
  const { time, drag } = lifecycle.video
  await runLifecycle(page, deskUrl, id, agents, videoMedium(page, time, drag), lifecycle.video, shape)
}

/** A context made by Playwright's browser.newPage is not persistent, and only a persistent one loads an extension. */
async function openWithoutExtension(browser: Browser, deskUrl: string, id: string) {
  const page = await browser.newPage({ ...view, locale: flows.locale, timezoneId: flows.timezoneId })
  await pinTheme(page)
  expect(page.context().serviceWorkers().filter((worker) => worker.url().startsWith("chrome-extension://"))).toEqual([])
  await openProduct(page, deskUrl, id)
  return page
}

/** Saves one own mark, reads it back from a fresh service snapshot, reopens it, closes the review and reopens it again. */
async function persist(fixtures: Fixtures, sample: string, medium: (page: Page) => Medium, note: string,
  reopened: (page: Page, mark: Marker, agents: readonly Marker[]) => Promise<void>, closed: (page: Page) => Promise<void>) {
  const { browser, deskUrl } = fixtures
  const { id, agents } = await seed(deskUrl, sample)
  const first = await openWithoutExtension(browser, deskUrl, id)
  const target = await medium(first).create(note)
  await first.close()

  const stored = await markersOf(deskUrl, id)
  const mark = checkSaved(agents, stored, target, note)

  const again = await openWithoutExtension(browser, deskUrl, id)
  await reopened(again, mark, agents)
  await again.close()

  await postDecision(deskUrl, id, decision)
  const done = await openWithoutExtension(browser, deskUrl, id)
  await reopened(done, mark, agents)
  await expect(done.getByRole("button", { name: /szerkesztése|törlése/u })).toHaveCount(0)
  await closed(done)
  await done.close()
  const final = await markersOf(deskUrl, id)
  agentsUnchanged(agents, final)
  expect(final).toStrictEqual(stored)
}

export async function imagePersistence(fixtures: Fixtures) {
  const { sample, note, drag } = persistence.image
  await persist(fixtures, sample, (page) => imageMedium(page, drag), note, async (page, mark) => {
    const row = page.getByRole("region", { name: "Jelölések", exact: true }).getByRole("listitem").filter({ hasText: note })
    await expect(row).toHaveCount(1)
    await expect(row.getByText(golden.rows.image, { exact: true })).toBeVisible()
    await expect(row.getByText(note, { exact: true })).toBeVisible()
    await expect(page.getByRole("button", { name: `${String(mark.n)}. jelölés, Utána`, exact: true })).toBeVisible()
  }, async (page) => {
    await expect(page.getByRole("button", { name: "Jelölés rajzolása", exact: true })).toBeDisabled()
  })
}

export async function textPersistence(fixtures: Fixtures) {
  const { sample, note, quote } = persistence.text
  const passage = golden.passages[quote]
  await persist(fixtures, sample, (page) => textMedium(page, quote), note, async (page, mark, agents) => {
    const [seeded] = agents
    if (!seeded) throw new Error("Missing seeded passage")
    expect(seeded).toMatchObject({ author: "agent", note, passage })
    const rows = page.getByTestId("text-mark-row")
    await expect(rows).toHaveCount(2)
    const own = rows.and(page.locator(`[data-mark-id="${mark.id}"]`))
    await expect(own.getByText(golden.rows.text.own, { exact: true })).toBeVisible()
    await expect(own.getByText(note, { exact: true })).toBeVisible()
    const agent = rows.and(page.locator(`[data-mark-id="${seeded.id}"]`))
    await expect(agent.getByText(golden.rows.text.agent, { exact: true })).toBeVisible()
    await expect(agent.getByText(note, { exact: true })).toBeVisible()
    for (const row of [own, agent]) {
      await expect(row).toHaveAttribute("data-passage-start", String(passage.start))
      await expect(row).toHaveAttribute("data-passage-end", String(passage.end))
    }
    const highlight = page.locator(`[data-text-side="after"] mark[data-mark-ids~="${mark.id}"][data-mark-ids~="${seeded.id}"]`)
    await expect(highlight).toHaveText(passage.quote)
    await expect(highlight).toBeVisible()
  }, async (page) => {
    await selectPassage(page, page.locator('[data-text-side="after"]'), passage.start, passage.end)
    await expect(page.getByRole("button", { name: /^Megjelölés/u })).toHaveCount(0)
  })
}

export async function videoPersistence(fixtures: Fixtures) {
  const { sample, note, time, drag } = persistence.video
  await persist(fixtures, sample, (page) => videoMedium(page, time, drag), note, async (page, mark) => {
    const row = page.getByTestId("video-mark-row").and(page.locator(`[data-mark-id="${mark.id}"]`))
    await expect(row.getByText(golden.rows.video, { exact: true })).toBeVisible()
    await expect(row.getByText(note, { exact: true })).toBeVisible()
    await pauseAt(page, time)
    await expectFrame(numberedFrame(page.locator("[data-video-stage]"), mark.n), golden.looks.rect)
  }, async (page) => {
    await expect(page.getByRole("button", { name: "Jelölés ide", exact: true })).toBeDisabled()
  })
}

export async function videoTimeOnly({ page, deskUrl }: Fixtures) {
  const { sample, time } = lifecycle.video
  const { id, agents } = await seed(deskUrl, sample)
  await openProduct(page, deskUrl, id)
  await pauseAt(page, time)
  await page.getByRole("button", { name: "Jelölés ide", exact: true }).click()
  await fillAndSave(page, page.locator("body"), "Mit látsz ennél a pillanatnál?", lifecycle.video.timeOnly)
  const mark = checkSaved(agents, await markersOf(deskUrl, id), { ...golden.noFrame, time }, lifecycle.video.timeOnly)
  await expect(page.getByTestId("video-mark-row").and(page.locator(`[data-mark-id="${mark.id}"]`))).toContainText(mark.note)
  await expect(page.locator("[data-video-stage]").locator(frames)).toHaveCount(0)
}

export async function variantNote({ page, deskUrl }: Fixtures, kind: "comment" | "decision") {
  const { id } = await seed(deskUrl, lifecycle.variant.sample)
  await openProduct(page, deskUrl, id)
  if (kind === "comment") await page.getByRole("tab", { name: /Megjegyzések/u }).click()
  const { label, value } = lifecycle.variant[kind]
  const field = page.getByRole("textbox", { name: label, exact: true })
  await field.fill(value)
  await page.getByRole("button", { name: `${lifecycle.variant.option} nagyítása`, exact: true }).click()
  const dialog = page.getByRole("dialog")
  await expect(dialog).toBeVisible()
  const noDialogs = await watchDialogs(page)
  await dialog.getByRole("button", { name: "Bezárás", exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await expect(field).toHaveValue(value)
  await noDialogs()
}

/** A closed variants review keeps the agent mark of the enlarged option and offers no drawing or row action. */
export async function variantClosed({ page, deskUrl }: Fixtures) {
  const { id, agents } = await seed(deskUrl, lifecycle.variant.sample)
  await postDecision(deskUrl, id, decision)
  await openProduct(page, deskUrl, id)
  await page.getByRole("button", { name: `${lifecycle.variant.option} nagyítása`, exact: true }).click()
  const medium = variantMedium(page, lifecycle.variant.option, lifecycle.variant.drag)
  for (const agent of agents) {
    await expect(medium.list.getByRole("listitem").filter({ hasText: agent.note })).toHaveCount(1)
  }
  await expect(medium.list.getByRole("button", { name: /szerkesztése|törlése/u })).toHaveCount(0)
  await expect(page.getByRole("dialog").getByRole("button", { name: "Jelölés rajzolása", exact: true })).toBeDisabled()
  expect(await rendered(page, medium.visuals, value => value.length === agents.length)).toHaveLength(agents.length)
  agentsUnchanged(agents, await markersOf(deskUrl, id))
}

/** The record checks reject a faked new mark, a changed agent record and a deleted mark that survived. */
export function negativeControls() {
  const agent: Marker = { id: "agent-1", n: 1, author: "agent", x: 0, y: 0, w: 0, h: 0, note: persistence.text.note,
    passage: { ...golden.passages["ingyen szállítunk"] } }
  const user: Marker = { ...agent, id: "user-2", n: 2, author: "user" }
  const timed = { id: user.id, n: 2, author: "user", ...golden.noFrame, time: 1.5, note: lifecycle.video.timeOnly } as const
  const checkTime = (mark: Marker) => checkSaved([agent], [agent, mark], { ...golden.noFrame, time: 1.5 }, timed.note)
  expect(checkTime(timed)).toEqual(timed)
  expect(() => checkTime({ ...timed, shape: "rect" })).toThrow()
  expect(() => checkTime({ ...timed, color: "blue" })).toThrow()
  expect(() => newUserMark([agent], [agent, user, user])).toThrow("Expected one new record, found 2")
  expect(newUserMark([agent], [agent, user])).toEqual(user)
  expect(() => newUserMark([agent], [agent])).toThrow("Expected one new record, found 0")
  expect(() => newUserMark([], [agent])).toThrow("The new record agent-1 belongs to agent")
  expect(() => newUserMark([agent], [{ ...agent, id: "agent-2" }])).toThrow("belongs to agent")
  expect(() => { agentsUnchanged([agent], [agent, user]) }).not.toThrow()
  expect(() => { agentsUnchanged([agent], [{ ...agent, note: "Más" }, user]) }).toThrow("Agent records changed")
  expect(() => { agentsUnchanged([agent], [user]) }).toThrow("Agent records changed")
  expect(() => { removed([agent], user.id) }).not.toThrow()
  expect(() => { removed([agent, user], user.id) }).toThrow("The deleted mark user-2 is still stored")
}
