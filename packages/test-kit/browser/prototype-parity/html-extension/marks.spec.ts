import { rendered, matches as sameValue } from "../../../src/browser/rendered.ts"
import { parity } from "../config.ts"
import { expect, type Locator, type Page } from "@playwright/test"
import {
  apronPlus, markDecision, markEdit, markKey, markNote, unsaved, variantKey,
} from "../../../fixtures/prototype-parity/html-extension/marks.ts"
import { samples } from "../../../fixtures/prototype-parity/shell-navigation/uploads.ts"
import { markScene, markScenes, ownership } from "../../../goldens/prototype-parity/html-extension/marks.ts"
import { sessions } from "../../../goldens/prototype-parity/html-extension/scenes.ts"
import { readDeskReviews, sha256 } from "../../app-routes/api.ts"
import { clickMenuLabel } from "../../app-routes/reads.ts"
import { markNumbers, observeFrames } from "../../frame-messages/instrumentation.ts"
import { compareLabels, differences, pixels, type Raster } from "../shared/compare.ts"
import { capture } from "../shared/evidence.ts"
import { glyphBounds, labels } from "../shared/reference.ts"
import { type BridgeChrome, bridgeReady, bridgeTest, drawButton } from "./chrome.ts"
import { checkFooter, reflow, substitutions } from "./checking.ts"
import { chooseWidth, settledFrames } from "./frames.ts"
import { prototypeAt } from "./reference.ts"

const test = bridgeTest()

const badge = (page: Page, text: string) => page.locator('[data-slot="badge"]').filter({ hasText: new RegExp(`^${text}$`) })
const preview = (page: Page) => page.locator("form").getByRole("img", { name: "A megjelölt HTML-oldal" })
const note = (page: Page) => page.getByRole("textbox", { name: "Mit látsz itt?" })
const markRows = (page: Page) => page.getByRole("region", { name: "Jelölések" }).getByRole("listitem")
const ownRow = (page: Page, text: string) => markRows(page).filter({ hasText: text })
const shot = async (page: Page) => pixels(await page.screenshot(parity.screenshot))
const missing = (page: Page) => page.getByText("A jelöléshez bővítmény kell", { exact: true })
const refused = (page: Page) => page.getByText("A bővítmény ezt a címet nem szolgálja ki", { exact: true })
const discard = (page: Page) => page.getByRole("alertdialog")

function seededReview(deskUrl: string, ids: ReadonlyMap<string, string>, key: string) {
  const id = ids.get(key)
  if (!id) throw new Error(`Missing product review for ${key}`)
  return { id, url: `${deskUrl}/?review=${id}` }
}

// The bytes behind a picture source: a data URL as it is, a stored picture as the server sends it.
async function bytesAt(page: Page, src: string) {
  const data = "data:image/png;base64,"
  if (src.startsWith(data)) return Buffer.from(src.slice(data.length), "base64")
  const response = await page.request.get(new URL(src, page.url()).href)
  expect(response.ok()).toBe(true)
  return response.body()
}

async function sourceBytes(page: Page, image: Locator) {
  await expect(image).toHaveJSProperty("complete", true)
  const src = await image.getAttribute("src")
  if (!src) throw new Error("Missing picture source")
  return bytesAt(page, src)
}

// A click lands where the target was when Playwright measured it. A resized window moves the frame and
// its document for a while, so the target is clicked once its box holds still between two reads.
async function settledClick(target: Locator, hover?: Locator) {
  let last = ""
  expect(await rendered(target, async () => {
    const box = JSON.stringify(await target.boundingBox())
    const still = box === last
    last = box
    return still
  }, sameValue(true))).toBe(true)
  if (hover) {
    await target.hover()
    await expect(hover).toBeVisible()
  }
  await target.click()
}

// jeloles-html.png: draw, click the apron plus, type the note, and scroll the frame's overflowing ancestors to the bottom.
async function markApron(page: Page) {
  await page.setViewportSize(markScene.viewport)
  await bridgeReady(page)
  await expect(page.frameLocator("iframe").locator("#summary")).toBeVisible()
  await settledFrames(page, "fit", 1)
  await drawButton(page).click()
  // Both frame scripts set touch-action none on the root once the picking message arrives.
  await expect(page.frameLocator("iframe").locator("html")).toHaveCSS("touch-action", "none")
  await settledClick(page.frameLocator("iframe").locator(apronPlus))
  await expect(preview(page)).toBeVisible()
  const bytes = await sourceBytes(page, preview(page))
  await note(page).fill(markNote)
  await page.locator("iframe").evaluate((frame) => {
    for (let node = frame.parentElement; node; node = node.parentElement) {
      if (node.scrollHeight > node.clientHeight) node.scrollTop = node.scrollHeight
    }
  })
  return bytes
}

async function saveMark(page: Page) {
  await page.getByRole("button", { name: "Mentés", exact: true }).press("Enter")
  await expect(ownRow(page, markNote)).toHaveCount(1)
}

// The saved picture of the own mark, opened from its row.
async function openPicture(page: Page, text: string) {
  await ownRow(page, text).getByRole("button", { name: /jelölés képe$/ }).click()
  const dialog = page.getByRole("dialog", { name: /jelölés képe$/ })
  await expect(dialog).toBeVisible()
  const bytes = await sourceBytes(page, dialog.getByRole("img", { name: "A megjelölt HTML-oldal" }))
  return { dialog, title: await dialog.getByRole("heading").innerText(), bytes }
}

// glyphBounds leaves the badges blank at a fixed width: the names come back and the picture has to equal the original.
async function restoreBadges(page: Page, name: string, original: Raster) {
  await page.locator('[data-slot="badge"]').evaluateAll((elements, name) => {
    for (const element of elements) {
      if (!(element instanceof HTMLElement) || element.style.justifyContent !== "flex-start") continue
      element.style.width = ""
      element.style.justifyContent = ""
      element.textContent = name
    }
  }, name)
  expect(differences(original, await shot(page), []), "the badge probe left the page as it was").toBe(0)
}

interface MarkRow {
  readonly n: string
  readonly author: string
  readonly edit: boolean
  readonly remove: boolean
}

// The badge number, the author line and the row's own edit and delete buttons.
async function readRows(page: Page): Promise<MarkRow[]> {
  return markRows(page).evaluateAll((items) => items.map((item) => ({
    n: item.querySelector('[data-slot="badge"]')?.textContent ?? "",
    author: item.querySelector("button span span")?.textContent.split(" · ")[0] ?? "",
    edit: item.querySelector('[aria-label$=". jelölés szerkesztése"]') !== null,
    remove: item.querySelector('[aria-label$=". jelölés törlése"]') !== null,
  })))
}

// Issue line 199: own rows carry both actions, agent rows neither.
function ownershipProblems(rows: readonly MarkRow[]) {
  return rows.flatMap(({ n, author, edit, remove }) => {
    const own = author === "Te"
    return edit === own && remove === own ? [] : [`mark ${n} by ${author}: edit ${String(edit)}, delete ${String(remove)}`]
  })
}

// The preview, the stored record and the reopened picture carry the same bytes.
function pictureProblems(pictures: Readonly<Record<string, Buffer>>) {
  const [first, ...rest] = Object.entries(pictures)
  if (!first) return ["no picture"]
  return rest.flatMap(([name, bytes]) => (bytes.equals(first[1]) ? [] : [`${name} differs from ${first[0]}`]))
}

test("marks: constructed faults are rejected by the ownership and picture checks", () => {
  expect(ownershipProblems(ownership)).toEqual([])
  expect(ownershipProblems([...ownership.slice(0, 2), { ...ownership[2], edit: false }]), "own row without edit").not.toEqual([])
  expect(ownershipProblems([...ownership.slice(0, 2), { ...ownership[2], remove: false }]), "own row without delete").not.toEqual([])
  expect(ownershipProblems([{ ...ownership[0], remove: true }]), "agent row with delete").not.toEqual([])
  expect(ownershipProblems([{ ...ownership[1], edit: true }]), "agent row with edit").not.toEqual([])

  const bytes = Buffer.from([137, 80, 78, 71, 1, 2, 3])
  const changed = Buffer.from(bytes)
  changed[6] = 4
  expect(pictureProblems({ preview: bytes, stored: Buffer.from(bytes), reopened: Buffer.from(bytes) })).toEqual([])
  expect(pictureProblems({ preview: bytes, stored: changed, reopened: Buffer.from(bytes) }), "one changed byte").not.toEqual([])
  expect(pictureProblems({ preview: bytes, stored: Buffer.from(bytes), reopened: bytes.subarray(0, 6) }), "a cut picture")
    .not.toEqual([])
  expect(pictureProblems({}), "no picture").not.toEqual([])
})

// Each fault is a real change to the marking scene that the window comparison has to see.
const faults: Record<string, (page: Page) => Promise<() => Promise<void>>> = {
  "an outline moved by one percent": async (page) => {
    const outline = page.locator('img[alt="A megjelölt HTML-oldal"] + [aria-hidden="true"]').last()
    const left = await outline.evaluate((element) => {
      if (!(element instanceof HTMLElement)) throw new Error("Expected the outline")
      const value = element.style.left
      element.style.left = `calc(${value} + 1%)`
      return value
    })
    return async () => { await outline.evaluate((element, value) => { if (element instanceof HTMLElement) element.style.left = value }, left) }
  },
  "a different picture": async (page) => {
    const image = page.locator('img[alt="A megjelölt HTML-oldal"]').last()
    const filter = await image.evaluate((element) => {
      if (!(element instanceof HTMLElement)) throw new Error("Expected the picture")
      const value = element.style.filter
      element.style.filter = "grayscale(1)"
      return value
    })
    return async () => { await image.evaluate((element, value) => { if (element instanceof HTMLElement) element.style.filter = value }, filter) }
  },
}

async function rejectsFaults(page: Page, checking: Raster, mask: (typeof markScenes)[number]["mask"]) {
  for (const [fault, inject] of Object.entries(faults)) {
    const restore = await inject(page)
    expect(differences(checking, await shot(page), [mask]), fault).toBeGreaterThan(0)
    await restore()
  }
  expect(differences(checking, await shot(page), [mask]), "every fault restored").toBe(0)
}

async function prepareMark(page: Page, map: ReturnType<typeof substitutions>) {
  await reflow(page, map)
  const bytes = await markApron(page)
  await reflow(page, map)
  return bytes
}

test("the HTML mark preview and saved picture reveal moved outlines and changed images", async ({ chrome, prototypeOrigin }) => {
  const map = substitutions((await samples()).issues)
  const [marking, saved] = markScenes
  const page = await chrome.open(prototypeOrigin, prototypeAt(prototypeOrigin, markKey))
  await prepareMark(page, map)
  await rejectsFaults(page, await shot(page), marking.mask)
  await saveMark(page)
  await openPicture(page, markNote)
  await reflow(page, map)
  await rejectsFaults(page, await shot(page), saved.mask)
})

test("jeloles-html.png and jeloles-html-kep.png match the prototype at DPR 2", async ({ referenceChrome, chrome, prototypeOrigin, deskUrl, seed }) => {
  const snapshot = await samples()
  const name = sessions[markScene.session]
  const map = substitutions(snapshot.issues)
  const [marking, saved] = markScenes

  const readOriginal = async () => {
    const reference = await referenceChrome.open(prototypeOrigin, prototypeAt(prototypeOrigin, markKey))
    const referenceBytes = await markApron(reference)
    const originals: Raster[] = []
    const bounds = []
    for (const { filename } of markScenes) {
      if (filename === saved.filename) {
        await saveMark(reference)
        await openPicture(reference, markNote)
      }
      await checkFooter(reference, "reference", marking.mask)
      const original = pixels(await capture(reference, "html-extension", "reference", filename))
      expect([original.width, original.height]).toEqual([markScene.png.width, markScene.png.height])
      const names = await labels(badge(reference, name))
      bounds.push(await glyphBounds(reference, badge(reference, name), [markScene.session], original, names))
      await restoreBadges(reference, name, original)
      originals.push(original)
    }
    return { referenceBytes, originals, bounds }
  }

  const readChecking = async () => {
    // Keep the checking prototype free of injected faults.
    const checking = await chrome.open(prototypeOrigin, prototypeAt(prototypeOrigin, markKey))
    const checkingBytes = await prepareMark(checking, map)
    const checkingMarking = await shot(checking)
    const expectedLabels = await labels(badge(checking, markScene.session))
    await saveMark(checking)
    const checkingPicture = await openPicture(checking, markNote)
    await reflow(checking, map)
    const expectedDialogLabels = await labels(badge(checking, markScene.session))
    const checkingDialog = await shot(checking)
    // Isolate the label's blur after the unchanged checking screenshot has been taken.
    const demo = await checkFooter(checking, "reference", marking.mask)
    await demo.evaluate((button) => { button.textContent = "Értesítések engedélyezése" })
    const notificationDialog = await shot(checking)
    expect(differences(checkingDialog, notificationDialog, [marking.mask])).toBeGreaterThan(0)
    expect(differences(checkingDialog, notificationDialog, [saved.mask])).toBe(0)
    return { checkingBytes, checkingMarking, expectedLabels, checkingPicture,
      expectedDialogLabels, checkingDialog, notificationDialog }
  }

  const readProduct = async () => {
    const { id, url } = seededReview(deskUrl, seed.ids, markKey)
    const product = await chrome.open(deskUrl, url)
    const productBytes = await markApron(product)
    await checkFooter(product, "result", marking.mask)
    const actualMarking = pixels(await capture(product, "html-extension", "result", marking.filename))
    const actualLabels = await labels(badge(product, markScene.session))
    await saveMark(product)
    const productPicture = await openPicture(product, markNote)
    await checkFooter(product, "result", marking.mask)
    const actualDialog = pixels(await capture(product, "html-extension", "result", saved.filename))
    const actualDialogLabels = await labels(badge(product, markScene.session))
    const stored = (await readDeskReviews(deskUrl)).find((review) => review.id === id)?.markers.find((marker) => marker.note === markNote)
    if (!stored?.picture) throw new Error("Missing stored picture")
    const storedBytes = await bytesAt(product, stored.picture.src)
    await product.reload()
    await bridgeReady(product)
    const reopened = await openPicture(product, markNote)
    return { productBytes, actualMarking, actualLabels, productPicture,
      actualDialog, actualDialogLabels, storedBytes, reopened }
  }

  // The unmodified prototype has its own extension origin. The other profile must
  // finish the checking scene before it switches the extension to the product.
  const [original, [control, observed]] = await Promise.all([
    test.step("Original marking scenes", readOriginal),
    (async () => [
      await test.step("Checking scenes", readChecking),
      await test.step("Stored and reopened scenes", readProduct),
    ] as const)(),
  ])
  const { referenceBytes, originals, bounds } = original
  const { checkingBytes, checkingMarking, expectedLabels, checkingPicture,
    expectedDialogLabels, checkingDialog, notificationDialog } = control
  const { productBytes, actualMarking, actualLabels, productPicture,
    actualDialog, actualDialogLabels, storedBytes, reopened } = observed
  const [originalMarking, originalDialog] = originals
  if (!originalMarking || !originalDialog) throw new Error("Missing original HTML marking scene")
  const report = {
    hashes: { reference: sha256(referenceBytes), checking: sha256(checkingBytes), product: sha256(productBytes) },
    titles: [checkingPicture.title, productPicture.title],
    raw: [differences(originalMarking, actualMarking, []), differences(originalDialog, actualDialog, [])],
    outside: [differences(checkingMarking, actualMarking, [marking.mask]), differences(checkingDialog, actualDialog, [saved.mask])],
  }
  console.log("marks", JSON.stringify({ bounds, ...report }))
  expect(bounds).toEqual(markScenes.map(({ rectangles }) => rectangles))
  for (const [expected, actual] of [[expectedLabels, actualLabels], [expectedDialogLabels, actualDialogLabels]] as const) {
    expect(expected).toHaveLength(1)
    expect(compareLabels(expected, actual)).toEqual([])
  }
  expect(pictureProblems({ reference: referenceBytes, checking: checkingBytes, product: productBytes })).toEqual([])
  expect(differences(notificationDialog, actualDialog, []), "only the footer label explains the blur").toBe(0)
  expect(pictureProblems({
    preview: productBytes, saved: productPicture.bytes, stored: storedBytes, reopened: reopened.bytes,
  })).toEqual([])
  expect(productPicture.title).toBe(checkingPicture.title)
  expect(report.outside, "different pixels outside the footer mask").toEqual([0, 0])
})

// The edited note and badge class arrive together, but the background can still be transitioning.
async function editedBadgeColor(row: Locator) {
  const number = row.locator('[data-slot="badge"]')
  await expect(number).toContainClass("bg-mark-green")
  return number.evaluate(async (element) => {
    const background = () => element.getAnimations().find((animation) =>
      animation instanceof CSSTransition && animation.transitionProperty === "background-color")
    const transition = background()
    if (transition) await transition.finished
    if (!element.isConnected || !element.classList.contains("bg-mark-green") || background()) {
      throw new Error("Edited mark badge changed during the background transition")
    }
    return getComputedStyle(element).backgroundColor
  })
}

// Issue lines 189 and 199: create, rewrite and delete the own mark. The agent marks stay as they are.
async function exerciseOwnMark<T>(page: Page, readStored?: () => Promise<T>) {
  const frame = page.locator("iframe")
  await page.setViewportSize(markScene.viewport)
  await bridgeReady(page)
  await expect(page.frameLocator("iframe").locator("#summary")).toBeVisible()
  const unmarked = pixels(await frame.screenshot(parity.screenshot))
  const preview = await markApron(page)
  await saveMark(page)
  const before = await readRows(page)
  const storedBefore = await readStored?.()
  const own = ownRow(page, markNote)
  const edit = own.getByRole("button", { name: /\. jelölés szerkesztése$/ })
  expect(ownershipProblems(before)).toEqual([])
  const picture = await openPicture(page, markNote)
  await picture.dialog.getByRole("button", { name: "Bezárás", exact: true }).click()
  await edit.click()
  await page.getByRole("textbox", { name: /\. jelölés szövege$/ }).fill(markEdit.note)
  await page.getByRole("button", { name: markEdit.color, exact: true }).click()
  await page.getByRole("region", { name: "Jelölések" }).getByRole("button", { name: "Mentés", exact: true }).click()
  const editedRow = ownRow(page, markEdit.note)
  await expect(editedRow).toHaveCount(1)
  const color = await editedBadgeColor(editedRow)
  const edited = await openPicture(page, markEdit.note)
  await edited.dialog.getByRole("button", { name: "Bezárás", exact: true }).click()
  const after = {
    rows: await readRows(page),
    badge: color,
  }
  expect(ownershipProblems(after.rows)).toEqual([])
  const storedAfter = await readStored?.()
  await editedRow.getByRole("button", { name: /\. jelölés törlése$/ }).click()
  await expect(editedRow).toHaveCount(0)
  const dialogs = await discard(page).count()
  await page.mouse.move(0, 0)
  const cleared = differences(unmarked, pixels(await frame.screenshot(parity.screenshot)), [])
  return {
    view: {
      before, after, dialogs, cleared, deleted: await readRows(page),
      pictures: pictureProblems({ preview, saved: picture.bytes, edited: edited.bytes }),
    },
    stored: [storedBefore, storedAfter, await readStored?.()],
  }
}

test("own HTML marks: own rows are rewritten and deleted at once, agent rows stay", async ({ chrome, prototypeOrigin, deskUrl, seed }) => {
  const reference = await exerciseOwnMark(await chrome.open(prototypeOrigin, prototypeAt(prototypeOrigin, markKey)))
  const { id, url } = seededReview(deskUrl, seed.ids, markKey)
  const stored = async () => {
    const marks = (await readDeskReviews(deskUrl)).find((review) => review.id === id)?.markers ?? []
    return marks
  }
  const result = await exerciseOwnMark(await chrome.open(deskUrl, url), stored)
  console.log("own marks", JSON.stringify({ reference, result }))
  expect(reference.view.before).toEqual(ownership)
  expect(reference.view).toMatchObject({ dialogs: 0, cleared: 0, deleted: ownership.slice(0, 2), pictures: [] })
  expect(result.view, "the product list matches the prototype list").toEqual(reference.view)
  // The stored record: the rewrite changes only the note and color, and the delete removes only the own mark.
  const [before, after, deleted] = result.stored
  expect(before?.find(({ author }) => author === "user")?.anchor).toBeDefined()
  expect(after).toEqual(before?.map((mark) => mark.author === "user"
    ? { ...mark, note: markEdit.note, color: "green" }
    : mark))
  expect(deleted).toEqual(before?.filter(({ author }) => author !== "user"))
})

// Issue lines 189 and 221. The enlarged frame uses the installed extension for its capture.
const variantAgent = ownership[0]
const variantOwn = { ...ownership[2], n: "2" }

async function openVariant(page: Page) {
  await page.getByRole("button", { name: /nagyítása$/ }).first().click()
  const dialog = page.getByRole("dialog")
  const frame = dialog.locator("iframe").contentFrame()
  await expect(frame.locator("#summary")).toBeVisible()
  await dialog.evaluate(async (element) => {
    await Promise.all(element.getAnimations().map((animation) => animation.finished))
  })
  return { dialog, frame, root: frame.locator("html") }
}

async function savedVariant(chrome: BridgeChrome, deskUrl: string, ids: ReadonlyMap<string, string>) {
  const { id, url } = seededReview(deskUrl, ids, variantKey)
  const read = async () => {
    const review = (await readDeskReviews(deskUrl)).find((item) => item.id === id)
    if (!review) throw new Error("Missing HTML variant review")
    return review
  }
  const agents = (await read()).markers
  expect(agents).toMatchObject([{ author: "agent", optionId: "a" }])
  const page = await chrome.open(deskUrl, url)
  await page.setViewportSize(markScene.viewport)
  const writes: string[] = []
  const path = `/api/reviews/${encodeURIComponent(id)}/markers`
  page.on("request", (request) => {
    const route = new URL(request.url()).pathname
    if (route === path || route.startsWith(`${path}/`)) writes.push(`${request.method()} ${route}`)
  })
  await observeFrames(page)
  const { dialog, frame, root } = await openVariant(page)
  expect(await rendered(root, () => markNumbers(root), sameValue(["1"]))).toEqual(["1"])
  await bridgeReady(page)
  await drawButton(page).click()
  await expect(root).toHaveCSS("touch-action", "none")
  // The drawing hint changes the parent layout outside the frame document.
  const plus = frame.locator(apronPlus)
  await settledClick(plus, frame.locator(`${apronPlus}:hover`))
  await expect(preview(page)).toBeVisible()
  const bytes = await sourceBytes(page, preview(page))
  await note(page).fill(markNote)
  await saveMark(page)
  expect(await rendered(root, () => markNumbers(root), sameValue(["1", "2"]))).toEqual(["1", "2"])
  expect(await readRows(page)).toEqual([variantAgent, variantOwn])
  const before = (await read()).markers
  const own = before.find((mark) => mark.author === "user")
  if (!own?.anchor || !own.picture) throw new Error("Missing variant anchor or picture")
  expect(own).toMatchObject({ note: markNote, color: "blue", optionId: "a" })
  expect(before).toEqual([...agents, own])
  expect(pictureProblems({ preview: bytes, stored: await bytesAt(page, own.picture.src) })).toEqual([])
  return { page, dialog, root, read, agents, own, bytes, url, writes, path }
}

function variantColor(root: Locator) {
  return root.evaluate((element) => {
    const layer = element.ownerDocument.defaultView?.frameTrace?.layer
    const badge = Array.from(layer?.querySelectorAll("span") ?? []).find((item) => item.textContent === "2")
    return badge && getComputedStyle(badge).backgroundColor
  })
}

test("enlarged HTML variant marks preserve the anchor and picture through editing and delete immediately", async ({ chrome, deskUrl, seed }) => {
  const { page, dialog, root, read, agents, own, bytes, writes, path } = await savedVariant(chrome, deskUrl, seed.ids)
  expect(await rendered(root, () => variantColor(root), sameValue("oklch(0.546 0.245 262.881)"))).toBe("oklch(0.546 0.245 262.881)")
  const region = dialog.getByRole("region", { name: "Jelölések" })
  await region.getByRole("button", { name: "2. jelölés szerkesztése" }).press("Enter")
  await region.getByRole("textbox", { name: /2\. jelölés szövege$/ }).fill(markEdit.note)
  await region.getByRole("button", { name: markEdit.color, exact: true }).press("Enter")
  await region.getByRole("button", { name: "Mentés", exact: true }).press("Enter")
  await expect(ownRow(page, markEdit.note)).toHaveCount(1)
  expect(await rendered(root, () => variantColor(root), sameValue("oklch(0.627 0.194 149.214)"))).toBe("oklch(0.627 0.194 149.214)")
  expect(await readRows(page)).toEqual([variantAgent, variantOwn])
  const after = (await read()).markers
  expect(after).toEqual([...agents, { ...own, note: markEdit.note, color: "green" }])
  const picture = after.find((mark) => mark.author === "user")?.picture
  if (!picture) throw new Error("Missing edited variant picture")
  expect(pictureProblems({ preview: bytes, edited: await bytesAt(page, picture.src) })).toEqual([])

  await region.getByRole("button", { name: "2. jelölés törlése" }).press("Enter")
  await expect(region.getByRole("listitem")).toHaveCount(1)
  await expect(discard(page)).toHaveCount(0)
  await expect(dialog).toBeVisible()
  expect(await rendered(root, () => markNumbers(root), sameValue(["1"]))).toEqual(["1"])
  expect(await readRows(page)).toEqual([variantAgent])
  expect((await read()).markers).toEqual(agents)
  const target = `${path}/${encodeURIComponent(own.id)}`
  expect(writes).toEqual([`POST ${path}`, `PATCH ${target}`, `DELETE ${target}`])
})

test("decided HTML variant marks remain visible and read-only when enlarged", async ({ chrome, deskUrl, seed }) => {
  const { page, dialog, read, agents, own, url } = await savedVariant(chrome, deskUrl, seed.ids)
  await dialog.getByRole("button", { name: "Ezt választom" }).press("Enter")
  await expect(dialog).toHaveCount(0)
  await page.getByRole("button", { name: markDecision.button, exact: true }).click()
  expect(await rendered(page, async () => (await read()).status, sameValue("decided"))).toBe("decided")
  await page.goto(url)
  const { root } = await openVariant(page)
  expect(await rendered(root, () => markNumbers(root), sameValue(["1", "2"]))).toEqual(["1", "2"])
  await expect(ownRow(page, markNote)).toHaveCount(1)
  expect(await readRows(page)).toEqual([variantAgent, { ...variantOwn, edit: false, remove: false }])
  await expect(drawButton(page)).toBeDisabled()
  expect((await read()).markers).toEqual([...agents, own])
})

async function reopenDecision(page: Page) {
  await page.getByRole("radio", { name: new RegExp(markDecision.option) }).click()
  await page.getByLabel("Megjegyzés vagy kért változtatás").fill(markDecision.note)
  await page.getByRole("button", { name: markDecision.button, exact: true }).click()
  // The save handler opens the next screen. Navigating before it runs loses the history view.
  const confirmation = page.locator('[data-slot="toast"]').filter({ hasText: "Döntés rögzítve" })
  await expect(confirmation).toBeVisible()

  await clickMenuLabel(page, "Döntések")
  const record = page.getByRole("row").filter({ hasText: markDecision.note })
  await record.getByRole("button", { name: /részletei$/ }).click()
  const details = page.getByRole("dialog", { name: "Döntés részletei" })
  await details.getByRole("button", { name: "Tétel megnyitása", exact: true }).click()
  await expect(page.frameLocator("iframe").locator("#summary")).toBeVisible()
}

test("a closed HTML review shows its marks and takes no new one while the extension is ready", async ({ chrome, prototypeOrigin, deskUrl, seed }) => {
  async function observe(origin: string, url: string) {
    const page = await chrome.open(origin, url)
    await markApron(page)
    await saveMark(page)
    await reopenDecision(page)
    await expect(markRows(page)).toHaveCount(ownership.length)
    await expect(drawButton(page)).toBeDisabled()
    return {
      rows: await readRows(page),
      drawing: await drawButton(page).isDisabled(),
      alerts: await missing(page).count() + await refused(page).count(),
    }
  }

  const reference = await observe(prototypeOrigin, prototypeAt(prototypeOrigin, markKey))
  expect(reference).toEqual({ rows: ownership.map((row) => ({ ...row, edit: false, remove: false })), drawing: true, alerts: 0 })
  const { url } = seededReview(deskUrl, seed.ids, markKey)
  expect(await observe(deskUrl, url)).toEqual(reference)
})

// Issue line 200: the iframe arrow scrolls the inner page, and Escape inside the frame leaves the drawing.
async function frameKeys(page: Page) {
  await bridgeReady(page)
  const content = page.frameLocator("iframe")
  await expect(content.locator("#summary")).toBeVisible()
  await chooseWidth(page, "390 px", 390, 1)
  const scrolls = () => Promise.all([
    content.locator("html").evaluate(() => ({ y: scrollY, room: document.documentElement.scrollHeight - innerHeight })),
    page.locator('[data-slot="scroll-area-viewport"]').evaluateAll((views) => views.map((view) => view.scrollTop)),
  ])
  await content.locator(apronPlus).focus()
  const [before, outer] = await scrolls()
  await page.keyboard.press("ArrowDown")
  expect(await rendered(content.locator("html"), async () => (await scrolls())[0].y, value => value > before.y)).toBeGreaterThan(before.y)
  const [after, outerAfter] = await scrolls()
  await drawButton(page).click()
  await expect(drawButton(page)).toHaveAttribute("aria-pressed", "true")
  await content.locator(apronPlus).focus()
  await page.keyboard.press("Escape")
  await expect(drawButton(page)).toHaveAttribute("aria-pressed", "false")
  return {
    room: before.room > 0, scrolled: after.y > before.y, outerStill: JSON.stringify(outer) === JSON.stringify(outerAfter),
    draft: await note(page).count(), dialogs: await discard(page).count(),
  }
}

test("the iframe arrow scrolls the inner page and Escape leaves the drawing", async ({ chrome, prototypeOrigin, deskUrl, seed }) => {
  const reference = await frameKeys(await chrome.open(prototypeOrigin, prototypeAt(prototypeOrigin, markKey)))
  const { url } = seededReview(deskUrl, seed.ids, markKey)
  const result = await frameKeys(await chrome.open(deskUrl, url))
  console.log("frame keys", JSON.stringify({ reference, result }))
  expect(reference).toEqual({ room: true, scrolled: true, outerStill: true, draft: 0, dialogs: 0 })
  expect(result).toEqual(reference)
})

// Issue line 200: each enlarged HTML variant window closes without a question, and the unsaved text stays.
async function enlargedNotes(page: Page) {
  const comment = page.getByLabel("Új megjegyzés az egész tételhez")
  const decision = page.getByLabel("Megjegyzés vagy kért változtatás")
  const enlarge = page.getByRole("button", { name: /nagyítása$/ })
  await expect(enlarge).toHaveCount(3)
  const closings = []
  for (const [index, field] of [[0, "comment"], [1, "decision"]] as const) {
    await page.getByRole("tab", { name: field === "comment" ? /^Megjegyzések/u : /^Döntés/u }).click()
    await (field === "comment" ? comment : decision).fill(unsaved[field])
    await enlarge.nth(index).click()
    const window = page.getByRole("dialog")
    await expect(window).toBeVisible()
    const title = await window.getByRole("heading").first().innerText()
    await expect(window.locator("iframe").contentFrame().locator("#summary")).toBeVisible()
    const close = window.getByRole("button", { name: "Bezárás", exact: true })
    await close.press("Enter")
    expect(await rendered(page, async () => (await window.count()) === 0 || (await discard(page).count()) > 0, sameValue(true))).toBe(true)
    closings.push({ title, open: await window.count(), question: await discard(page).allInnerTexts() })
  }
  await page.getByRole("tab", { name: /^Megjegyzések/u }).click()
  const kept = { comment: await comment.inputValue() }
  await page.getByRole("tab", { name: /^Döntés/u }).click()
  return { closings, kept: { ...kept, decision: await decision.inputValue() } }
}

test("the enlarged HTML variant windows keep the unsaved comment and decision text", async ({ chrome, prototypeOrigin, deskUrl, seed }) => {
  const reference = await enlargedNotes(await chrome.open(prototypeOrigin, prototypeAt(prototypeOrigin, variantKey)))
  const { url } = seededReview(deskUrl, seed.ids, variantKey)
  const result = await enlargedNotes(await chrome.open(deskUrl, url))
  console.log("enlarged", JSON.stringify({ reference, result }))
  expect(reference.kept).toEqual(unsaved)
  expect(reference.closings.map(({ open, question }) => [open, question])).toEqual([[0, []], [0, []]])
  expect(result).toEqual(reference)
})

test("clicking the visible close button dismisses the enlarged HTML variant without scrolling", async ({ chrome, prototypeOrigin, deskUrl, seed }) => {
  const { url } = seededReview(deskUrl, seed.ids, variantKey)
  for (const [origin, target] of [[prototypeOrigin, prototypeAt(prototypeOrigin, variantKey)], [deskUrl, url]] as const) {
    const page = await chrome.open(origin, target)
    await page.setViewportSize(parity.marks)
    await page.getByRole("button", { name: /nagyítása$/ }).first().click()
    const dialog = page.getByRole("dialog")
    await expect(dialog.locator("iframe").contentFrame().locator("#summary")).toBeVisible()
    const close = dialog.getByRole("button", { name: "Bezárás", exact: true })
    await expect(close).toBeInViewport({ ratio: 1 })
    await close.click()
    await expect(dialog).toHaveCount(0)
    await expect(discard(page)).toHaveCount(0)
  }
})
