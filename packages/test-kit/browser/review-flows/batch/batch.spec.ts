import { sessionLabels } from "../../../goldens/review-flows/labels.ts"
import { checkLabels, compareLabels, rejectChangedLabel } from "../shared/labels.ts"
import { reviewsRoutes } from "@easter-review-desk/http-contract/reviews/group"
import { rendered, matches as sameValue } from "@easter-review-desk/browser-harness/browser/rendered"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { scale } from "@easter-review-desk/test-fixtures/browser/review-flows/config"
import { expect, type Locator, type Page } from "@playwright/test"
import { pinTheme } from "@easter-review-desk/browser-harness/browser/pinned-theme"
import { batch } from "@easter-review-desk/test-fixtures/review-flows/batch/batch"
import { type BatchUpload, batchPictures, batchUpload, readBatch, seedBatch } from "@easter-review-desk/test-fixtures/review-flows/batch/seed"
import { agentMark, footerButton, scenes as golden, wide } from "../../../goldens/review-flows/batch/batch.ts"
import { differences } from "../shared/compare.ts"
import { zipBytes } from "@easter-review-desk/test-fixtures/browser/app-routes/zip"
import { sampleFiles } from "@easter-review-desk/test-fixtures/browser/review-flows/shared/seed"
import { deskTest } from "../shared/service.ts"
import { artworkIds, badgeSelector, identify, mismatches, storedFacts } from "./compare.ts"
import { drawRegion, expectedRegion, geometryMismatches } from "./region.ts"
import { observe, openBatch, parts, play, saveMark, saveWhole, scenes } from "./scenes.ts"

const test = deskTest().extend<object, { fixture: BatchUpload }>({
  // Only immutable source data is shared. Each Desk still gets a fresh database.
  fixture: [async ({}, use) => { await use(await batchUpload()) }, { scope: "worker" }],
  browser: [async ({ playwright, launchOptions, headless }, use) => {
    const profile = await mkdtemp(join(tmpdir(), "batch-chromium-"))
    try {
      await mkdir(join(profile, "Default"))
      // Browser decorations depend on installed dictionaries. Use the same
      // preference for every page of the suite.
      await writeFile(join(profile, "Default", "Preferences"), JSON.stringify({ browser: { enable_spellchecking: false } }))
      const context = await playwright.chromium.launchPersistentContext(profile, { ...launchOptions, headless })
      try {
        const browser = context.browser()
        if (!browser) throw new Error("Missing Chromium browser")
        await use(browser)
      } finally {
        await context.close()
      }
    } finally {
      await rm(profile, { recursive: true, force: true })
    }
  }, { scope: "worker" }],
})
test.use({ viewport: batch.viewport, colorScheme: batch.colorScheme })

async function remove(target: Locator) {
  const restore = await target.evaluateHandle((element) => {
    const marker = document.createComment("removed")
    element.replaceWith(marker)
    return () => { marker.replaceWith(element) }
  })
  return async () => { await restore.evaluate((reset) => { reset() }) }
}

const frameOf = (page: Page) => parts(page).detail.locator("[data-frame-id]").getAttribute("data-frame-id")

test("sample attachments preserve the upload bytes and archive member order", async () => {
  const first = { name: "kép.png", type: "image/png", bytes: Uint8Array.of(0, 255) }
  const second = { ...first, name: "pictures/empty.png", bytes: new Uint8Array() }
  expect(sampleFiles([])).toEqual([])
  expect(sampleFiles([first])).toEqual([first])
  const files = [second, first]
  expect(sampleFiles(files)).toEqual([{
    name: "upload.zip", type: "application/zip", bytes: Buffer.from(await zipBytes(files)),
  }])
})

test("the comparators reject constructed failures", () => {
  const image = { width: 3, height: 1, data: Uint32Array.of(0, 0, 0) }
  const mask = [{ x: 1, y: 0, width: 1, height: 1 }]
  const changed = { ...image, data: Uint32Array.of(0, 0, 1) }
  expect(differences(image, changed, mask)).toBe(1)
  expect(differences(image, { ...image, data: Uint32Array.of(0, 1, 0) }, mask)).toBe(0)
  expect(() => differences(image, { ...image, width: 1, height: 3 }, mask)).toThrow("Wrong PNG dimensions")

  const label = { text: "s-w22", baseline: 118 }
  for (const actual of [{ ...label, text: "s-w2" }, { ...label, baseline: 119 }]) {
    expect(compareLabels([label], [actual])).toEqual([{ index: 0, expected: label, actual }])
  }
  expect(() => compareLabels([label], [])).toThrow("Wrong session label count")

  const facts = golden["sorozat.png"].facts
  expect(mismatches(facts, { ...facts })).toEqual([])
  expect(mismatches(facts, { ...facts, heading: golden["sorozat-atnezett.png"].facts.heading })).toEqual(["heading"])
  expect(mismatches(facts, { ...facts, marks: facts.marks + " " + facts.marks })).toEqual(["marks"])
  expect(mismatches(facts, { ...facts, whole: batch.wholeNote })).toEqual(["whole"])

  const mark = { n: 2, author: "user" as const, frameId: batch.second, note: batch.markNote, x: 0.1, y: 0.55, w: 0.8, h: 0.2, color: "red" as const, shape: "rect" as const }
  const agent = { ...agentMark, author: "agent" as const }
  const review = { markers: [agent, mark], frames: [] }
  const stored = storedFacts({ ...review, markers: review.markers.map(({ ...marker }) => ({ ...marker })) })
  expect(stored.agent).toHaveLength(1)
  for (const wrong of [
    { ...mark, frameId: batch.first }, { ...mark, x: 0.11 }, { ...mark, note: batch.markNote + " " + batch.wholeNote },
  ]) {
    expect(mismatches(stored, storedFacts({ frames: [], markers: [agent, wrong] }))).toEqual(["user"])
  }
  expect(mismatches(stored, storedFacts({ frames: [], markers: [{ ...agent, note: "másik" }, mark] }))).toEqual(["agent"])

  const bounds = { left: 123.40625, top: 211.1875, width: 390.34375, height: 470.015625 }
  const exact = expectedRegion(bounds, wide)
  const drawn = { bounds, down: exact.down, up: exact.up }
  expect(exact.down.x).not.toBe(bounds.left + bounds.width * wide.start.x)
  expect(geometryMismatches(wide, drawn, exact.region)).toEqual([])
  expect(geometryMismatches(wide, drawn, { ...exact.region, x: exact.region.x + Number.EPSILON })).toEqual(["x"])
  expect(geometryMismatches(wide, drawn, { ...exact.region, w: exact.region.w - Number.EPSILON })).toEqual(["w"])
  expect(geometryMismatches(wide, drawn, { ...exact.region, h: Math.fround(exact.region.h) })).toEqual(["h"])
  expect(geometryMismatches(wide, { ...drawn, down: { ...drawn.down, x: drawn.down.x + 1 / 64 } }, exact.region)).toEqual(["down.x"])
  expect(geometryMismatches(wide, { ...drawn, up: { ...drawn.up, y: drawn.up.y + 1 / 64 } }, exact.region)).toEqual(["up.y"])
  expect(geometryMismatches({ ...wide, end: { ...wide.end, x: wide.end.x + 0.001 } }, drawn, exact.region)).toEqual(["up.x", "w"])

  const layout = { x: 0, y: 0, width: 390, height: 470, objectFit: "fill", objectPosition: "50% 50%", cssWidth: "390px", cssHeight: "470px" }
  const art = [
    { id: "a", alt: "A, 390 px", width: 390, height: 470, svg: "svg-a", png: "png-a" },
    { id: "b", alt: "B, 390 px", width: 390, height: 470, svg: "svg-b", png: "png-b" },
  ]
  const shown = (alt: string, data: string, width = 390) => ({ alt, thumbnail: alt ? null : "B, 390 px nagyítása", width, height: 470, data, layout })
  expect(identify([shown("A, 390 px", "svg-a"), shown("", "svg-b")], art, "svg")).toEqual(["a", "b"])
  expect(identify([shown("A, 390 px", "png-a"), shown("", "png-b")], art, "png")).toEqual(["a", "b"])
  expect(() => identify([shown("", "png-a")], art, "png")).toThrow("Misplaced batch image")
  expect(() => identify([shown("A, 390 px", "png-b")], art, "png")).toThrow("Misplaced batch image A, 390 px shows B, 390 px")
  expect(() => identify([shown("A, 390 px", "")], art, "png")).toThrow("Unmapped batch image A, 390 px")
  expect(() => identify([shown("A, 390 px", "svg-a")], art, "png")).toThrow("Unmapped batch image A, 390 px")
  expect(() => identify([shown("A, 390 px", "png-a", 1440)], art, "png")).toThrow("Wrong natural size of batch image a")
})

for (const scene of scenes) {
  const expected = golden[scene]
  const shell = !expected.facts.fullScreen
  const footer = async (target: Page, name: string) => {
    const button = target.locator("button").filter({ hasText: name })
    await expect(button).toBeVisible()
    await expect(button).toHaveText(name)
    expect(await button.boundingBox()).toEqual({ x: footerButton.x / scale, y: footerButton.y / scale,
      width: footerButton.width / scale, height: footerButton.height / scale })
  }

  // The pictures the scene shows, in order: the list of the shell, the detail, then the reviewed pictures.
  const shownPictures = (pictures: ReturnType<typeof batchPictures>) => {
    const reviewed: string[] = [...batch.approved, batch.first]
    if (expected.user.frameId === batch.second) reviewed.push(batch.second)
    const list = pictures.map(({ id }) => id).filter((id) => !reviewed.includes(id) || id === expected.frame)
    return [...(shell ? list : []), expected.frame, ...reviewed]
  }

  test(`${scene} rejects a missing heading, changed badge and missing or swapped picture`, async ({ page, deskUrl, fixture }) => {
    const pictures = batchPictures(fixture)
    const originals = shownPictures(pictures)
    await page.clock.setFixedTime(new Date(batch.clock))
    await seedBatch(deskUrl, fixture)
    await page.goto(deskUrl)
    await play(page, scene)
    expect(await artworkIds(page, pictures, "png")).toEqual(originals)

    const restoreHeading = await remove(parts(page).heading)
    expect((await observe(page)).heading).not.toBe(expected.facts.heading)
    await restoreHeading()
    expect((await observe(page)).heading).toBe(expected.facts.heading)
    await rejectChangedLabel(page.locator(badgeSelector))

    const picture = page.locator("[data-batch-detail] img").first()
    const other = pictures.find(({ id }) => id !== expected.frame)
    if (!other) throw new Error("Missing other picture")
    const restorePicture = await remove(picture)
    expect(await artworkIds(page, pictures, "png")).not.toEqual(originals)
    await restorePicture()
    expect(await artworkIds(page, pictures, "png")).toEqual(originals)
    await picture.evaluate(async (image, src) => {
      if (!(image instanceof HTMLImageElement)) throw new Error("Expected an image")
      image.src = src
      await image.decode()
    }, "data:image/png;base64," + other.png)
    await expect(artworkIds(page, pictures, "png")).rejects.toThrow("Misplaced batch image")
  })

  test(`${scene}: the product plays the scene and stores the own mark`, async ({ page, deskUrl, fixture }) => {
    const { snapshot } = fixture
    const pictures = batchPictures(fixture)
    const originals = shownPictures(pictures)
    const headings = new Map<string, string>(snapshot.reviews.flatMap((review) => review.kind === "batch"
      ? review.frames.map((frame) => [`${frame.page} · ${String(frame.shot.width)} px`, frame.id] as const) : []))
    expect(headings.get(expected.facts.heading)).toBe(expected.frame)
    await page.clock.setFixedTime(new Date(batch.clock))
    const seeded = await seedBatch(deskUrl, fixture)
    await page.goto(deskUrl)
    const drawn = await play(page, scene)
    const observed = await observe(page)
    expect(page.viewportSize()).toEqual(batch.viewport)
    expect(await page.evaluate(() => devicePixelRatio)).toBe(scale)
    expect(await frameOf(page)).toBe(expected.frame)
    expect(await artworkIds(page, pictures, "png")).toEqual(originals)
    if (shell) await footer(page, "Értesítések engedélyezése")
    const review = await readBatch(deskUrl, seeded.reviewId)
    expect(review.frames).toHaveLength(26)
    const stored = storedFacts(review)
    expect(stored.verdicts[expected.user.frameId]).toEqual(["change", expected.facts.whole || undefined])
    expect(stored.agent).toEqual([{ ...agentMark, color: undefined, shape: undefined }])
    expect(stored.user).toHaveLength(1)
    const [marker] = stored.user
    if (!marker) throw new Error("Missing own mark")
    const { x, y, w, h, ...user } = marker
    expect(user).toEqual({ n: 2, author: "user", ...expected.user })
    expect(geometryMismatches(expected.drawn, drawn, { x, y, w, h })).toEqual([])
    await expect(page.locator(badgeSelector)).toHaveText(["s-w22"], { useInnerText: true })
    await checkLabels(page.locator(badgeSelector), sessionLabels, scene)
    if (expected.facts.dialog !== null) {
      await expect(parts(page).dialog.getByRole("button", { name: "Mégse", exact: true })).toBeFocused()
    }
    expect(observed).toEqual(expected.facts)
  })
}

async function drawFullScreen(page: Page, deskUrl: string, fixture: BatchUpload) {
  const seeded = await seedBatch(deskUrl, fixture)
  const stored = await readBatch(deskUrl, seeded.reviewId)
  await page.goto(deskUrl)
  await openBatch(page)
  const ui = parts(page)
  const id = await frameOf(page)
  expect(id).toBe(batch.first)
  const frame = stored.frames.find((item) => item.id === id)
  if (!frame) throw new Error("Missing initial frame")
  await expect(ui.picture).toHaveAttribute("src", frame.shot.src)
  const chrome = [
    page.locator("[data-sidebar=sidebar]"), page.locator("header").filter({ has: ui.fullScreen }),
    page.getByRole("heading", { name: /^Átnézett képek/ }), page.locator("[data-batch-list]"),
    page.getByRole("group", { name: "Képszélesség" }), page.getByRole("progressbar"),
  ]
  const exposed = (target: Locator) => target.evaluateAll((nodes) => nodes.some((node) => {
    const rect = node.getBoundingClientRect()
    return node.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2))
  }))
  for (const target of chrome) expect(await exposed(target)).toBe(true)
  await ui.fullScreen.click()
  await expect(ui.exit).toBeVisible()
  for (const target of chrome) expect(await exposed(target)).toBe(false)
  await page.getByRole("button", { name: "Változtatni X" }).click()
  const drawn = await drawRegion(page, ui.picture, batch.wide)
  await ui.mark.fill(batch.markNote)
  await ui.save.click()
  await expect(ui.detail).toBeFocused()
  expect(await rendered(page, async () => (await readBatch(deskUrl, seeded.reviewId)).markers.length, sameValue(stored.markers.length + 1))).toBe(stored.markers.length + 1)
  const saved = storedFacts(await readBatch(deskUrl, seeded.reviewId))
  expect(saved.agent).toEqual(storedFacts(stored).agent)
  expect(saved.user).toHaveLength(1)
  const [marker] = saved.user
  if (!marker) throw new Error("Missing own mark")
  const { x, y, w, h, ...user } = marker
  expect(user).toEqual({ n: 2, author: "user", frameId: id, note: batch.markNote, color: "blue", shape: "rect" })
  expect(geometryMismatches(wide, drawn, { x, y, w, h })).toEqual([])
  const shifted = { ...wide, start: { ...wide.start, x: wide.start.x + 0.001 } }
  expect(geometryMismatches(shifted, drawn, { x, y, w, h })).toEqual(["down.x", "x", "w"])
  await page.keyboard.press("Escape")
  await expect(ui.exit).toBeHidden()
  for (const target of chrome) expect(await exposed(target)).toBe(true)
  expect(await frameOf(page)).toBe(id)
  await expect(ui.picture).toHaveAttribute("src", frame.shot.src)
  await page.getByRole("button", { name: "Vissza", exact: true }).click()
  await openBatch(page, "Termék szerkesztése · 1440 px")
  await page.getByRole("button", { name: "Termék szerkesztése, 390 px vissza a szerkesztőbe" }).click()
  await expect(ui.heading).toHaveText(batch.firstHeading)
  expect(await frameOf(page)).toBe(id)
  await expect(ui.detail.getByText(batch.markNote, { exact: true })).toBeVisible()
  expect(storedFacts(await readBatch(deskUrl, seeded.reviewId)).user).toEqual(saved.user)
}

test("full screen: the form saves the exact region on the original picture and reopens", async ({ page, deskUrl, fixture }) => {
  await page.clock.setFixedTime(new Date(batch.clock))
  await drawFullScreen(page, deskUrl, fixture)
})

test("full screen: the same save and reopening in a clean profile without the extension", async ({ browser, deskUrl, fixture }) => {
  const context = await browser.newContext({ viewport: batch.viewport, deviceScaleFactor: scale, colorScheme: batch.colorScheme })
  await pinTheme(context)
  const page = await context.newPage()
  await page.clock.setFixedTime(new Date(batch.clock))
  await drawFullScreen(page, deskUrl, fixture)
  expect(await page.evaluate(() => {
    const scope: object = globalThis
    if (!("chrome" in scope) || !scope.chrome || typeof scope.chrome !== "object" || !("runtime" in scope.chrome)) return "undefined"
    const runtime = scope.chrome.runtime
    return runtime && typeof runtime === "object" && "id" in runtime ? typeof runtime.id : "undefined"
  })).toBe("undefined")
  await context.close()
})

async function openSeeded(page: Page, deskUrl: string, fixture: BatchUpload) {
  await page.clock.setFixedTime(new Date(batch.clock))
  const seeded = await seedBatch(deskUrl, fixture)
  await page.goto(deskUrl)
  await openBatch(page)
  return seeded
}

test("OK on an own mark asks first: Mégse keeps the work, Törlöm approves and advances", async ({ page, deskUrl, fixture }) => {
  const { reviewId } = await openSeeded(page, deskUrl, fixture)
  const ui = parts(page)
  await page.keyboard.press("x")
  await saveMark(page, batch.markNote, batch.wide)
  await saveWhole(page, batch.wholeNote)
  const before = storedFacts(await readBatch(deskUrl, reviewId))
  expect(before.verdicts[batch.first]).toEqual(["change", batch.wholeNote])
  expect(before.user.map(({ frameId, note }) => [frameId, note])).toEqual([[batch.first, batch.markNote]])
  await ui.detail.focus()
  await page.keyboard.press("a")
  await expect(ui.dialog).toHaveAccessibleName("Törlöd a kép megjegyzését és 1 jelölését?")
  await expect(ui.dialog).toHaveAccessibleDescription("A kép „Rendben” jelzést kap. Az agent jelölései megmaradnak.")
  await expect(ui.dialog.getByRole("button")).toHaveText(["Mégse", "Törlöm"])
  await ui.dialog.getByRole("button", { name: "Mégse", exact: true }).click()
  await expect(ui.dialog).toBeHidden()
  expect(storedFacts(await readBatch(deskUrl, reviewId))).toEqual(before)
  await expect(ui.heading).toHaveText(batch.firstHeading)
  await page.keyboard.press("a")
  await ui.dialog.getByRole("button", { name: "Törlöm", exact: true }).click()
  await expect(ui.heading).toHaveText(batch.secondHeading)
  const after = storedFacts(await readBatch(deskUrl, reviewId))
  expect(after.user).toEqual([])
  expect(after.agent).toEqual(before.agent)
  expect(after.verdicts[batch.first]).toEqual(["ok", undefined])
})

test("the rest approves only the remaining pictures, closing persists one decision and the closed series is read-only", async ({ page, deskUrl, fixture }) => {
  const { reviewId } = await openSeeded(page, deskUrl, fixture)
  const ui = parts(page)
  const close = page.getByRole("button", { name: "Lezárás", exact: true })
  await expect(close).toBeDisabled()
  await page.keyboard.press("x")
  await saveMark(page, batch.markNote, batch.wide)
  const before = await readBatch(deskUrl, reviewId)
  const pending = new Set(before.frames.filter(frame => frame.verdict === undefined).map(frame =>
    reviewsRoutes.setFrameResult.replace(":reviewId", encodeURIComponent(reviewId)).replace(":frameId", encodeURIComponent(frame.id))))
  expect(pending.size).toBeGreaterThan(0)
  // Closing stays disabled while the individual frame writes are in flight.
  const approved = page.waitForResponse(response => {
    if (response.request().method() !== "PATCH") return false
    expect(response.status()).toBe(200)
    expect(pending.delete(new URL(response.url()).pathname)).toBe(true)
    return pending.size === 0
  })
  await Promise.all([approved, page.getByRole("button", { name: "A többi rendben", exact: true }).click()])
  await expect(close).toBeEnabled()
  const stored = await readBatch(deskUrl, reviewId)
  expect(stored.frames.filter((frame) => frame.verdict === "ok")).toHaveLength(25)
  expect(stored.frames.find((frame) => frame.id === batch.first)?.verdict).toBe("change")
  expect(stored.rounds.filter((round) => round.outcome !== undefined)).toHaveLength(0)
  const finish = reviewsRoutes.finishBatch.replace(":reviewId", encodeURIComponent(reviewId))
  const [decision] = await Promise.all([
    page.waitForResponse(response => response.request().method() === "POST" && new URL(response.url()).pathname === finish),
    close.click(),
  ])
  expect(decision.ok()).toBe(true)
  const closed = await readBatch(deskUrl, reviewId)
  expect(closed.rounds.filter(round => round.outcome !== undefined)).toHaveLength(1)
  expect(closed.rounds.at(-1)?.outcome).toBe("accepted-with-changes")
  expect(closed.markers).toEqual(stored.markers)
  expect(closed.frames).toEqual(stored.frames)
  await page.getByRole("button", { name: "Vissza", exact: true }).click()
  await page.getByRole("group", { name: "Kire vár" }).getByRole("button", { name: "Mind", exact: true }).click()
  await page.getByRole("button", { name: /^Admin oldalak: 13 oldal két szélességben/ }).click()
  await page.getByRole("button", { name: /Megnyitás/ }).click()
  await expect(ui.detail).toBeVisible()
  await expect(page.getByText("Elfogadva változtatással")).toBeVisible()
  await expect(page.getByRole("button", { name: "Változtatni X" })).toHaveCount(0)
  await expect(ui.detail.getByRole("button", { name: "1. jelölés, Vezérlőpult, 390 px" })).toBeVisible()
  await expect(page.getByRole("alert")).toContainText("25 rendben, 1 változtatás kell")
  await expect(page.getByRole("alert")).toContainText(batch.markNote)
})

test("editing a reopened mark preserves the picture and deleting the last own mark restores it to unreviewed", async ({ page, deskUrl, fixture }) => {
  const { reviewId } = await openSeeded(page, deskUrl, fixture)
  const ui = parts(page)
  const read = async () => storedFacts(await readBatch(deskUrl, reviewId))
  const initial = await read()
  await page.keyboard.press("x")
  await saveMark(page, batch.markNote, batch.wide)
  const created = await read()
  expect(created.user).toHaveLength(1)
  expect(created.agent).toEqual(initial.agent)
  await page.reload()
  await openBatch(page, batch.secondHeading)
  await page.getByRole("button", { name: "Termék szerkesztése, 390 px vissza a szerkesztőbe" }).click()
  expect(await frameOf(page)).toBe(batch.first)
  const drawing = ui.detail.getByRole("button", { name: "2. jelölés, Termék szerkesztése, 390 px" })
  const removeMark = ui.detail.getByRole("button", { name: "2. jelölés törlése" })
  await expect(drawing).toBeVisible()
  await expect(removeMark).toBeVisible()
  await ui.detail.getByRole("button", { name: "2. jelölés szerkesztése" }).click()
  await ui.detail.getByRole("textbox", { name: "A 2. jelölés szövege" }).fill(batch.circleNote)
  await ui.colors.getByRole("button", { name: "Zöld" }).click()
  await ui.detail.getByRole("button", { name: "Kör" }).click()
  await ui.save.click()
  await expect(ui.detail.getByText(batch.circleNote, { exact: true })).toBeVisible()
  expect(await read()).toEqual({
    ...created, user: [{ ...created.user[0], note: batch.circleNote, color: "green", shape: "ellipse" }],
  })
  await removeMark.click()
  await expect(drawing).toHaveCount(0)
  await expect(ui.detail.getByText(batch.circleNote, { exact: true })).toHaveCount(0)
  await expect(ui.dialog).toHaveCount(0)
  expect(await read()).toEqual(initial)
  await page.getByRole("button", { name: /vissza a szerkesztőbe/ }).first().click()
  await expect(ui.detail.getByText(agentMark.note, { exact: true })).toBeVisible()
  await expect(ui.detail.getByRole("button", { name: /jelölés (szerkesztése|törlése)/ })).toHaveCount(0)
})
