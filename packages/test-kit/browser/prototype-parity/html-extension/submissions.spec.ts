import { rendered, matches as sameValue } from "../../../src/browser/rendered.ts"
import { parity, scale } from "../config.ts"
import { expect, type JSHandle, type Locator, type Page } from "@playwright/test"
import { seedDesk, submissionPictures } from "../../../fixtures/prototype-parity/html-extension/uploads.ts"
import { samples } from "../../../fixtures/prototype-parity/shell-navigation/uploads.ts"
import {
  assignDialog, scene, sessions, submissionGroups, submissionScenes, submissionsScene,
} from "../../../goldens/prototype-parity/html-extension/scenes.ts"
import { compareLabels, differences, pixels, type Raster, type Rectangle } from "../shared/compare.ts"
import { capture } from "../shared/evidence.ts"
import { glyphBounds, labels, openPrototype, replaceArtwork } from "../shared/reference.ts"
import { deskTest } from "../shared/service.ts"
import {
  choose, counter, dialog, dialogProblems, expectedScreen, openAssignment, openSubmissions, pictures, readDialog, readPictures,
  readScreen, screenProblems, type DialogRead,
} from "./cards.ts"
import { checkFooter, productDialog, productScreen, productText, reflow, substitutions } from "./checking.ts"

const test = deskTest()
test.use({ viewport: submissionsScene.viewport, colorScheme: scene.colorScheme })

const settings = { viewport: submissionsScene.viewport, deviceScaleFactor: scale, colorScheme: scene.colorScheme }
const emptyDialog: DialogRead = { title: assignDialog.title, description: assignDialog.description, ...assignDialog.empty }
const filledDialog: DialogRead = { title: assignDialog.title, description: assignDialog.description, ...assignDialog.populated }

const sessionBadges = (page: Page, texts: readonly string[]) =>
  page.locator('[data-slot="badge"]').filter({ hasText: new RegExp(`^(?:${texts.join("|")})$`) })

async function read(page: Page) {
  return { screen: await readScreen(page), dialog: await readDialog(page) }
}

const footerMask = (({ x, y, width, height }) => ({ x: x / scale, y: y / scale, width: width / scale, height: height / scale }))(submissionsScene.footerButton)
const resize = (target: Locator, width: string) => target.evaluate((element, width) => {
  if (element instanceof HTMLElement) element.style.width = width
}, width)

async function shownPictures() {
  const snapshot = await samples()
  const art = submissionPictures(snapshot.submissions)
  const marks = submissionGroups.empty.groups.flatMap(({ cards }): readonly { readonly id: string }[] => cards)
    .flatMap(({ id }) => snapshot.submissions.find((submission) => submission.id === id)?.marks ?? [])
  const shown = marks.map(({ picture }) => {
    const found = art.find(({ src }) => src === picture.src)
    if (!found) throw new Error(`Missing picture ${picture.src}`)
    return found
  })
  expect(shown).toHaveLength(4)
  return {
    snapshot,
    svgs: shown.map(({ svg, width, height }) => ({ width, height, data: svg.toString("base64") })),
    pngs: shown.map(({ png, width, height }) => ({ width, height, data: png.toString("base64") })),
  }
}

// Each fault is a real change to the screen that the screenshot comparison has to see.
type Fault = (page: Page) => Promise<JSHandle<() => void>>
const remove = (target: Locator): ReturnType<Fault> => target.evaluateHandle((element) => {
  const marker = document.createComment("removed")
  element.replaceWith(marker)
  return () => { marker.replaceWith(element) }
})
const retext = (target: Locator, text: string): ReturnType<Fault> => target.evaluateHandle((element, text) => {
  const original = element.textContent
  element.textContent = text
  return () => { element.textContent = original }
}, text)
const faults: Record<string, Fault> = {
  "the picture of another submission": (page) => pictures(page).first().evaluateHandle((image) => {
    if (!(image instanceof HTMLImageElement)) throw new Error("Expected a picture")
    const source = image.src
    const other = [...document.querySelectorAll("figure img")].at(-1)
    if (!(other instanceof HTMLImageElement)) throw new Error("Expected another picture")
    image.src = other.src
    return () => { image.src = source }
  }),
  "a missing mark frame": (page) => remove(page.locator('figure [aria-hidden="true"]').first()),
  "a missing note": (page) => remove(page.locator("figure figcaption").first()),
  "a wrong unassigned count": (page) => retext(counter(page), "3"),
  "a wrong group heading": (page) => retext(page.locator('section[aria-label="Nem hozzárendelt"] h2'), "Nem hozzárendelt (3)"),
}
const dialogFaults: Record<string, Fault> = {
  "a filled session selector": (page) => retext(dialog(page).locator('[data-slot="select-value"]').first(), "s-w27"),
  "an enabled save button": (page) => dialog(page).getByRole("button", { name: "Hozzárendelés", exact: true }).evaluateHandle((button) => {
    button.removeAttribute("disabled")
    button.removeAttribute("data-disabled")
    return () => { button.setAttribute("disabled", ""); button.setAttribute("data-disabled", "") }
  }),
}

test("constructed faults are rejected by the submission checks", async () => {
  const { submissions } = await samples()
  const good = expectedScreen(submissionGroups.empty, submissions)
  expect(screenProblems(good, good)).toEqual([])
  const [unassigned, assigned] = good.groups
  const [cart] = unassigned?.cards ?? []
  const [products] = assigned?.cards ?? []
  if (!unassigned || !assigned || !cart || !products) throw new Error("Missing expected groups")
  const [picture] = cart.pictures
  if (!picture) throw new Error("Missing expected picture")
  const withCart = (changed: typeof cart) => ({ ...good, groups: [{ ...unassigned, cards: [changed, ...unassigned.cards.slice(1)] }, assigned] })
  const broken = {
    "a wrong counter": { ...good, counter: "3" },
    "a missing counter": { ...good, counter: null },
    "swapped groups": { ...good, groups: [assigned, unassigned] },
    "a missing card": { ...good, groups: [{ ...unassigned, cards: unassigned.cards.slice(1) }, assigned] },
    "an extra card": { ...good, groups: [unassigned, { ...assigned, cards: [...assigned.cards, cart] }] },
    "another note": withCart({ ...cart, notes: ["A szállítási díj nem elég feltűnő."] }),
    "another sent time": withCart({ ...cart, sent: "Beküldve: 26 perce" }),
    "a picture of another size": withCart({ ...cart, pictures: [{ ...picture, height: 593 }] }),
    "a shifted mark frame": withCart({ ...cart, pictures: [{ ...picture, x: picture.x + 0.001 }] }),
    "a missing picture": withCart({ ...cart, pictures: [] }),
    "a session name in place of the ID": { ...good, groups: [unassigned, { ...assigned, cards: [{ ...products, badges: ["koordinátor", "SHOP-101"] }] }] },
    "an assigned card without its badges": { ...good, groups: [unassigned, { ...assigned, cards: [{ ...products, badges: [] }] }] },
    "a missing assignment button": withCart({ ...cart, buttons: [] }),
  }
  for (const [fault, read] of Object.entries(broken)) expect(screenProblems(read, good), fault).not.toEqual([])

  expect(dialogProblems(emptyDialog, emptyDialog)).toEqual([])
  expect(dialogProblems(filledDialog, filledDialog)).toEqual([])
  expect(dialogProblems(null, emptyDialog)).not.toEqual([])
  expect(dialogProblems({ ...emptyDialog, save: true }, emptyDialog)).not.toEqual([])
  expect(dialogProblems({ ...emptyDialog, session: "s-w27" }, emptyDialog)).not.toEqual([])
  expect(dialogProblems({ ...emptyDialog, description: "Beküldés: Pénztár." }, emptyDialog)).not.toEqual([])
  expect(dialogProblems({ ...emptyDialog, placeholders: 2 }, emptyDialog)).not.toEqual([])
  expect(dialogProblems(emptyDialog, filledDialog)).not.toEqual([])
  expect(dialogProblems({ ...filledDialog, issue: "SHOP-102" }, filledDialog)).not.toEqual([])
})

// One changed pixel right outside each side of a mask has to count as a difference.
function outsideMask(raster: Raster, { x, y, width, height }: Rectangle) {
  return [[x - 1, y], [x + width, y], [x, y - 1], [x, y + height]].map(([column = 0, row = 0]) => {
    const data = raster.data.slice()
    const index = row * raster.width + column
    data[index] = (data[index] ?? 0) ^ 0x00ffffff
    return { at: [column, row], changed: { ...raster, data } }
  })
}

async function settlePrototypeShell(page: Page) {
  const viewport = page.locator('main > [data-slot="scroll-area"] > [data-slot="scroll-area-viewport"]')
  const { before, after, focused } = await viewport.evaluate(async (element) => {
    const active = document.activeElement
    const header = element.querySelector("header")
    if (!header) throw new Error("Missing submissions shell header")
    const box = (node: Element) => {
      const { x, y, width, height } = node.getBoundingClientRect()
      return { x, y, width, height }
    }
    const layout = () => ({
      offsets: [window.scrollX, window.scrollY, element.scrollLeft, element.scrollTop],
      header: box(header),
      pictures: [...element.querySelectorAll("figure img")].map(box),
    })
    const before = layout()
    const start = element.scrollTop
    for (const top of [start + 1, start]) {
      const scrolled = new Promise<Event>((resolve) => {
        element.addEventListener("scroll", resolve, { once: true })
      })
      element.scrollTop = top
      if (element.scrollTop !== top) throw new Error("Submissions shell did not reach the requested offset")
      await scrolled
    }
    return { before, after: layout(), focused: document.activeElement === active }
  })
  expect(focused).toBe(true)
  expect(after).toEqual(before)
  expect(await rendered(page, () => viewport.evaluate((element) => {
    const track = element.parentElement?.querySelector(':scope > [data-slot="scroll-area-scrollbar"][data-orientation="vertical"]')
    const thumb = track?.querySelector('[data-slot="scroll-area-thumb"]')
    if (!(track instanceof HTMLElement && thumb instanceof HTMLElement)) return "missing vertical scrollbar"
    const visible = { opacityProperty: true, visibilityProperty: true }
    if (!track.checkVisibility(visible) || !thumb.checkVisibility(visible)) return "hidden vertical scrollbar"
    const trackStyle = getComputedStyle(track)
    const thumbStyle = getComputedStyle(thumb)
    const paddingTop = Number.parseFloat(trackStyle.paddingTop)
    const marginTop = Number.parseFloat(thumbStyle.marginTop)
    const inset = paddingTop + Number.parseFloat(trackStyle.paddingBottom)
    const margin = marginTop + Number.parseFloat(thumbStyle.marginBottom)
    const usable = Math.min(track.offsetHeight, element.clientHeight - inset - margin)
    const height = Math.max(16, usable * element.clientHeight / element.scrollHeight)
    const rail = track.getBoundingClientRect()
    const box = thumb.getBoundingClientRect()
    return {
      overflow: element.hasAttribute("data-has-overflow-y"),
      contained: box.width > 0 && box.left >= rail.left && box.right <= rail.right && box.bottom <= rail.bottom,
      topError: box.top - (rail.top + paddingTop + marginTop),
      heightError: thumb.offsetHeight - Math.round(height),
    }
  }), sameValue({ overflow: true, contained: true, topError: 0, heightError: 0 }))).toEqual({ overflow: true, contained: true, topError: 0, heightError: 0 })
}

type Artwork = Awaited<ReturnType<typeof shownPictures>>

async function openReference(page: Page, withDialog: boolean) {
  await page.clock.setFixedTime(new Date(scene.clock))
  await openPrototype(page)
  await openSubmissions(page)
  await settlePrototypeShell(page)
  if (withDialog) await openAssignment(page)
}

async function normalize(page: Page, { snapshot, pngs }: Artwork) {
  await reflow(page, substitutions(snapshot.issues))
  const art = pictures(page)
  const boxes = () => art.evaluateAll((nodes) => nodes.map((node) => {
    const { x, y, width, height } = node.getBoundingClientRect()
    return { x, y, width, height }
  }))
  const svgBoxes = await boxes()
  const sources = pngs.map(({ data }) => "data:image/png;base64," + data)
  await replaceArtwork(art, sources)
  expect(await readPictures(page)).toEqual(pngs)
  expect(await boxes()).toEqual(svgBoxes)
  const demo = await checkFooter(page, "reference", submissionsScene.footerButton)
  return { art, boxes, svgBoxes, sources, demo }
}

async function comparison(page: Page, withDialog: boolean, artwork: Artwork) {
  const { demo } = await normalize(page, artwork)
  const expected = await read(page)
  expect(screenProblems(expected.screen, expectedScreen(submissionGroups.empty, artwork.snapshot.submissions))).toEqual([])
  if (withDialog) expect(dialogProblems(expected.dialog, emptyDialog)).toEqual([])
  else expect(expected.dialog).toBeNull()
  const badges = await labels(sessionBadges(page, Object.keys(sessions)))
  const checking = pixels(await page.screenshot(parity.screenshot))
  if (!withDialog) return { expected, badges, checking }

  // The dialog blurs exactly 51 changed pixels beyond the ordinary footer button.
  await retext(demo, "Értesítések engedélyezése")
  const notification = pixels(await page.screenshot(parity.screenshot))
  expect(differences(checking, notification, [submissionsScene.footerButton])).toBe(51)
  return { expected, badges, checking, notification }
}

for (const { filename, dialog: withDialog, rectangles, mask } of submissionScenes) {
  const masks = [mask]
  const controls = withDialog ? { ...faults, ...dialogFaults } : faults
  for (const [fault, inject] of Object.entries(controls)) {
    test(`${filename}: screenshot detects ${fault}`, async ({ page }) => {
      const artwork = await shownPictures()
      await openReference(page, withDialog)
      await normalize(page, artwork)
      const baseline = pixels(await page.screenshot(parity.screenshot))
      const restore = await inject(page)
      const changed = pixels(await page.screenshot(parity.screenshot))
      expect(differences(baseline, changed, masks), fault).toBeGreaterThan(0)
      await restore.evaluate((reset) => { reset() })
      const restored = pixels(await page.screenshot(parity.screenshot))
      expect(differences(baseline, restored, masks), fault).toBe(0)
    })
  }

  test(`${filename}: geometry and artwork checks reject altered controls`, async ({ page }) => {
    const artwork = await shownPictures()
    await openReference(page, withDialog)
    const { art, boxes, svgBoxes, sources, demo } = await normalize(page, artwork)
    await resize(art.first(), "50%")
    expect(await boxes(), "a resized picture").not.toEqual(svgBoxes)
    await resize(art.first(), "")
    expect(await boxes()).toEqual(svgBoxes)
    await resize(demo, "100px")
    expect(await demo.boundingBox(), "a resized footer button").not.toEqual(footerMask)
    await resize(demo, "")
    expect(await demo.boundingBox()).toEqual(footerMask)
    await replaceArtwork(art, sources.toReversed())
    expect(await readPictures(page)).not.toEqual(artwork.pngs)
    await replaceArtwork(art, sources)
    await art.first().evaluate((node) => { node.remove() })
    expect(await readPictures(page)).not.toEqual(artwork.pngs)
  })

  test(`${filename}: Beküldések matches the prototype at 1440 × 1100`, async ({ page, browser, deskUrl }) => {
    const artwork = await shownPictures()
    const map = substitutions(artwork.snapshot.issues)
    await openReference(page, withDialog)
    const reference = await read(page)
    expect(await readPictures(page)).toEqual(artwork.svgs)
    await checkFooter(page, "reference", submissionsScene.footerButton)
    const original = pixels(await capture(page, "html-extension", "reference", filename))
    expect([original.width, original.height]).toEqual([submissionsScene.png.width, submissionsScene.png.height])
    const badges = sessionBadges(page, Object.values(sessions))
    const names = await labels(badges)
    const bounds = await glyphBounds(page, badges, names.map(({ text }) => productText(map, text)), original, names)
    console.log("OA2", filename, JSON.stringify({ names: names.map(({ text }) => text), bounds }))
    expect(bounds).toEqual(rectangles)

    // glyphBounds modifies badge content. Compare against an independent, pristine page.
    const probe = await browser.newPage(settings)
    const { expected, checking, notification, badges: expectedLabels } = await (async () => {
      await openReference(probe, withDialog)
      expect(await read(probe)).toEqual(reference)
      return comparison(probe, withDialog, artwork)
    })().finally(() => probe.close())
    if (notification) expect(differences(checking, notification, masks)).toBe(0)

    await seedDesk(deskUrl)
    await page.goto(deskUrl)
    await openSubmissions(page)
    if (withDialog) await openAssignment(page)
    const result = await read(page)
    expect(await readPictures(page)).toEqual(artwork.pngs)
    await checkFooter(page, "result", submissionsScene.footerButton)
    const actual = pixels(await capture(page, "html-extension", "result", filename))
    const raw = differences(original, actual, [])
    const outside = differences(checking, actual, masks)
    console.log(filename, JSON.stringify({ result, raw, outside }))
    expect(result).toEqual(expected)
    expect(compareLabels(expectedLabels, await labels(sessionBadges(page, Object.keys(sessions))))).toEqual([])
    expect(outside, "different pixels outside the footer button").toBe(0)
    if (notification) expect(differences(notification, actual, [])).toBe(0)
    for (const { at, changed } of outsideMask(actual, mask)) {
      expect(differences(checking, changed, masks), `one pixel at ${at.join(",")}`).toBe(1)
    }
  })
}

async function assign(page: Page, session: string, issue: string) {
  await openAssignment(page)
  await choose(page, "Munkamenet", session)
  await choose(page, "Issue", issue)
  const filled = await readDialog(page)
  await dialog(page).getByRole("button", { name: "Hozzárendelés", exact: true }).click()
  await expect(dialog(page)).toHaveCount(0)
  await expect(page.getByRole("heading", { name: assignDialog.focus, exact: true })).toBeFocused()
  return { filled, screen: await readScreen(page), focus: await page.evaluate(() => document.activeElement?.textContent ?? "") }
}

test("a filled assignment enables saving and moves the first card like the prototype", async ({ page, deskUrl }) => {
  const snapshot = await samples()
  const map = substitutions(snapshot.issues)
  const { session, issue } = assignDialog.populated
  const title = snapshot.issues.find(({ key }) => key === issue)?.title
  if (!title) throw new Error(`Missing issue ${issue}`)
  await page.clock.setFixedTime(new Date(scene.clock))
  await openPrototype(page)
  await openSubmissions(page)
  const prototypeRun = await assign(page, sessions[session], `${issue} · ${title}`)
  const reference = { ...prototypeRun, filled: productDialog(map, prototypeRun.filled), screen: productScreen(map, prototypeRun.screen) }

  await seedDesk(deskUrl)
  await page.goto(deskUrl)
  await openSubmissions(page)
  const result = await assign(page, session, issue)
  console.log("assignment", JSON.stringify({ reference, result }))
  expect(result).toEqual(reference)
  expect(dialogProblems(result.filled, filledDialog)).toEqual([])
  const populated = expectedScreen(submissionGroups.populated, snapshot.submissions)
  expect(screenProblems(result.screen, populated)).toEqual([])
  expect(result.focus).toBe(assignDialog.focus)

  await page.reload()
  await openSubmissions(page)
  expect(screenProblems(await readScreen(page), populated)).toEqual([])
})
