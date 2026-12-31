import { checkLabels } from "../review-flows/shared/labels.ts"
import { sessionLabels } from "../../goldens/extension-flows/labels.ts"
import { scale } from "@easter-review-desk/test-fixtures/browser/extension-flows/config"
import { expect, type Locator, type Page } from "@playwright/test"
import { seedDesk, submissionPictures } from "@easter-review-desk/test-fixtures/extension-flows/uploads"
import { samples } from "@easter-review-desk/test-fixtures/review-flows/shell-navigation/uploads"
import { assignment, submissions as submissionReads } from "../../goldens/extension-flows/prototype.ts"
import {
  assignDialog, scene, sessions, submissionGroups, submissionScenes, submissionsScene,
} from "../../goldens/extension-flows/scenes.ts"
import { replaceArtwork } from "../review-flows/shared/artwork.ts"
import { deskTest } from "../review-flows/shared/service.ts"
import {
  choose, dialog, dialogProblems, expectedScreen, openAssignment, openSubmissions, pictures, readDialog, readPictures,
  readScreen, screenProblems, type DialogRead,
} from "./cards.ts"
import { checkFooter } from "./checking.ts"

const sessionBadges = (page: Page, texts: readonly string[]) =>
  page.locator('[data-slot="badge"]').filter({ hasText: new RegExp(`^(?:${texts.join("|")})$`) })
const test = deskTest()
test.use({ viewport: submissionsScene.viewport, colorScheme: scene.colorScheme })

const emptyDialog: DialogRead = { title: assignDialog.title, description: assignDialog.description, ...assignDialog.empty }
const filledDialog: DialogRead = { title: assignDialog.title, description: assignDialog.description, ...assignDialog.populated }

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
    pngs: shown.map(({ png, width, height }) => ({ width, height, data: png.toString("base64") })),
  }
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

for (const { filename, dialog: withDialog } of submissionScenes) {
  test(`${filename}: Beküldések at 1440 × 1100`, async ({ page, deskUrl }) => {
    const { snapshot, pngs } = await shownPictures()
    await page.clock.setFixedTime(new Date(scene.clock))
    await seedDesk(deskUrl)
    await page.goto(deskUrl)
    await openSubmissions(page)
    if (withDialog) await openAssignment(page)
    const result = await read(page)
    expect(await readPictures(page)).toEqual(pngs)
    const footer = await checkFooter(page, submissionsScene.footerButton)
    console.log(filename, JSON.stringify({ result }))
    expect(screenProblems(result.screen, expectedScreen(submissionGroups.empty, snapshot.submissions))).toEqual([])
    if (withDialog) expect(dialogProblems(result.dialog, emptyDialog)).toEqual([])
    else expect(result.dialog).toBeNull()
    await checkLabels(sessionBadges(page, Object.keys(sessions)), sessionLabels, filename)
    expect(result).toEqual(submissionReads[filename])

    // Intrinsic dimensions stay unchanged when CSS resizes the rendered image.
    const art = pictures(page)
    const boxes = () => art.evaluateAll(nodes => nodes.map(node => {
      const { x, y, width, height } = node.getBoundingClientRect()
      return { x, y, width, height }
    }))
    const original = await boxes()
    await resize(art.first(), "50%")
    expect(await boxes(), "a resized picture").not.toEqual(original)
    await resize(art.first(), "")
    expect(await boxes()).toEqual(original)

    await resize(footer, "100px")
    expect(await footer.boundingBox(), "a resized footer button").not.toEqual(footerMask)
    await resize(footer, "")
    expect(await footer.boundingBox()).toEqual(footerMask)

    const sources = pngs.map(({ data }) => "data:image/png;base64," + data)
    await replaceArtwork(art, sources.toReversed())
    expect(await readPictures(page)).not.toEqual(pngs)
    await replaceArtwork(art, sources)
    expect(await readPictures(page)).toEqual(pngs)
    expect(await boxes()).toEqual(original)
    await art.first().evaluate((node) => { node.remove() })
    expect(await readPictures(page)).not.toEqual(pngs)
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

test("a filled assignment enables saving and moves the first card", async ({ page, deskUrl }) => {
  const snapshot = await samples()
  const { session, issue } = assignDialog.populated
  await page.clock.setFixedTime(new Date(scene.clock))
  await seedDesk(deskUrl)
  await page.goto(deskUrl)
  await openSubmissions(page)
  const result = await assign(page, session, issue)
  console.log("assignment", JSON.stringify({ result }))
  expect(result).toEqual(assignment)
  expect(dialogProblems(result.filled, filledDialog)).toEqual([])
  const populated = expectedScreen(submissionGroups.populated, snapshot.submissions)
  expect(screenProblems(result.screen, populated)).toEqual([])
  expect(result.focus).toBe(assignDialog.focus)

  await page.reload()
  await openSubmissions(page)
  expect(screenProblems(await readScreen(page), populated)).toEqual([])
})
