import { authenticate, deskFetch } from "@easter-review-desk/browser-harness/browser/login"
import { matches, rendered } from "@easter-review-desk/browser-harness/browser/rendered"
import { config as defaults } from "@easter-review-desk/browser-harness/config"
import { suite } from "@easter-review-desk/test-fixtures/browser/server-restart/config"
import { fileURLToPath } from "node:url"
import { expect, type Page } from "@playwright/test"
import { test } from "@easter-review-desk/browser-harness/browser/pinned-theme"
import { readDecisionDetail, readDeskReviews, sha256, uploadReview } from "@easter-review-desk/test-fixtures/browser/app-routes/api"
import { expectScreen, imageHash, openReviewFromInbox, saveDecisionThroughPanel, waitForInboxRows } from "../app-routes/reads.ts"
import { prototypeUploads } from "@easter-review-desk/test-fixtures/browser/server-restart/prototype"
import { withServer } from "./server.ts"

const note = "mehet, de a gombot javítsd 1280-on"
const summary = "a gomb 1280-on a kártyán belül van"
const evidence = new URL(`../../../../docs/evidence/${suite.correctionScreenshot}`, import.meta.url)

async function withOverflowingButton(page: Page, bytes: Uint8Array) {
  const overflow = await page.evaluate(async (data) => {
    const image = new Image()
    image.src = "data:image/png;base64," + data
    await image.decode()
    const canvas = document.createElement("canvas")
    canvas.width = image.width
    canvas.height = image.height
    const context = canvas.getContext("2d")
    if (!context) throw new Error("Missing canvas context")
    context.drawImage(image, 0, 0)
    context.fillStyle = "white"
    context.fillRect(218, 308, 88, 34)
    context.drawImage(image, 218, 308, 88, 34, 242, 308, 88, 34)
    return canvas.toDataURL().slice("data:image/png;base64,".length)
  }, Buffer.from(bytes).toString("base64"))
  return Buffer.from(overflow, "base64")
}

test("returns the corrected card to the live queue and preserves the first decision across restart", async ({ page, browser }) => {
  const card = (await prototypeUploads()).find(({ prototypeId }) => prototypeId === "r-price")
  if (!card) throw new Error("Missing product card")
  const { meta, files } = card
  const corrected = files.find(({ name }) => name === "picture-9.png")
  if (!corrected) throw new Error("Missing 1280 px after image")
  const overflow = await withOverflowingButton(page, corrected.bytes)
  const original = files.map((file) => file === corrected ? { ...file, bytes: overflow } : file)

  await withServer(async (origin, restart) => {
    await authenticate(page.context(), origin)
    await page.goto(origin)
    await expectScreen(page, "Várakozók")
    const { reviewId, round } = await uploadReview(origin, meta, original)
    expect(round).toBe(1)
    await waitForInboxRows(page, [reviewId])
    await openReviewFromInbox(page, reviewId)
    await page.getByRole("button", { name: "1280 px", exact: true }).click()
    const after = page.getByRole("img", { name: "Utána", exact: true })
    expect(await rendered(after, () => imageHash(after), matches(sha256(overflow)))).toBe(sha256(overflow))
    const decision = await saveDecisionThroughPanel(page, {
      option: "Elfogadom az újat", note, button: "Elfogadom változtatással",
    })
    expect(decision).toMatchObject({ reviewId, outcome: "accepted-with-changes", note })
    await expectScreen(page, "Várakozók")
    await waitForInboxRows(page, [])

    const question = "Most már a kártyán belül van a gomb?"
    expect(await uploadReview(origin, { ...meta, reviewId, summary, question }, files)).toEqual({ reviewId, round: 2 })
    await waitForInboxRows(page, [reviewId])
    await expect(page.locator(`#inbox-row-${reviewId}`)).toContainText("2. kör")
    await restart()
    const [current] = await readDeskReviews(origin)
    expect(current).toMatchObject({ id: reviewId, status: "waiting-user", question, rounds: [{ n: 1, note }, { n: 2, summary }] })
    const archived = await readDecisionDetail(origin, decision.id)
    expect(archived.decision).toMatchObject(decision)
    expect(archived.round).toMatchObject({ n: 1, question: meta.question })
    const shots = archived.round.sides?.flatMap(({ shots }) => shots) ?? []
    expect(shots).toHaveLength(original.length)
    const hashes = await Promise.all(shots.map(async ({ src }) => {
      const response = await deskFetch(new URL(src, origin))
      expect(response.status).toBe(200)
      return sha256(new Uint8Array(await response.arrayBuffer()))
    }))
    expect(hashes).toEqual(original.map(({ bytes }) => sha256(bytes)))
    console.log(JSON.stringify({ chrome: browser.version(), reviewId, decision, question: archived.round.question, hashes }))

    await page.reload()
    await openReviewFromInbox(page, reviewId)
    await page.getByRole("button", { name: "1280 px", exact: true }).click()
    expect(await rendered(after, () => imageHash(after), matches(sha256(corrected.bytes)))).toBe(sha256(corrected.bytes))
    await page.getByRole("tab", { name: "Körök (2)" }).click()
    const rounds = page.getByRole("tabpanel").getByRole("listitem")
    await expect(rounds.filter({ hasText: "2. kör" }).getByText(summary, { exact: true })).toBeVisible()
    await expect(rounds.filter({ hasText: "1. kör" }).getByText(note, { exact: true })).toBeVisible()
    await page.screenshot({ path: fileURLToPath(evidence), animations: defaults.rendering.animations })
  })
})
