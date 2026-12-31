import { matches, rendered } from "@easter-review-desk/browser-harness/browser/rendered"
import { queriesRoutes } from "@easter-review-desk/http-contract/queries/group"
import { createHash } from "node:crypto"
import { readFile } from "node:fs/promises"
import { expect, type APIRequestContext } from "@playwright/test"
import { Schema } from "effect"
import { seed, test } from "./browser-fixture.ts"
import { prototypePictures } from "@easter-review-desk/test-fixtures/browser/decision-history/cases"
import { archive } from "./read-fixture.ts"

const ArchivedMedia = Schema.Struct({
  round: Schema.Struct({
    kind: Schema.String,
    question: Schema.String,
    sides: Schema.optionalKey(Schema.Array(Schema.Struct({
      shots: Schema.Array(Schema.Struct({ src: Schema.String })),
    }))),
    panes: Schema.optionalKey(Schema.Array(Schema.Struct({
      bundle: Schema.Struct({
        entry: Schema.String,
        files: Schema.Record(Schema.String, Schema.String),
      }),
    }))),
  }),
})
const decodeDetail = Schema.decodeUnknownSync(ArchivedMedia)

async function archived(request: APIRequestContext, origin: string, id: string) {
  const response = await request.get(`${origin}${queriesRoutes.decisionDetail.replace(":decisionId", encodeURIComponent(id))}`)
  await expect(response).toBeOK()
  return decodeDetail(await response.json())
}

function digest(bytes: Uint8Array) {
  return createHash("sha256").update(bytes).digest("hex")
}

async function hashSources(request: APIRequestContext, origin: string, urls: readonly (string | undefined)[]) {
  return Promise.all(urls.map(async (url) => {
    if (url === undefined) throw new Error("Missing archived media URL")
    expect(url).toMatch(/^\/api\/media\//)
    const response = await request.get(new URL(url, origin).href)
    await expect(response).toBeOK()
    return digest(await response.body())
  }))
}

function sources({ round }: typeof ArchivedMedia.Type) {
  return round.kind === "html"
    ? round.panes?.map(({ bundle }) => bundle.files[bundle.entry]) ?? []
    : round.sides?.flatMap(({ shots }) => shots.map(({ src }) => src)) ?? []
}

for (const kind of ["picture", "html"] as const) {
  test(`opens the original ${kind} decision after the question and both sources change`, async ({
    deskUrl, page, request,
  }) => {
    const { first, original, second, latest } = archive(await seed(request, deskUrl, kind))
    expect([first.round, second.round]).toEqual([1, 2])
    expect(second.reviewId).toBe(first.reviewId)
    expect(first.question).not.toBe(second.question)
    const oldDetail = await archived(request, deskUrl, original.id)
    const newDetail = await archived(request, deskUrl, latest.id)
    expect(oldDetail.round.question).toBe(first.question)
    expect(newDetail.round.question).toBe(second.question)
    const oldHashes = await hashSources(request, deskUrl, sources(oldDetail))
    const newHashes = await hashSources(request, deskUrl, sources(newDetail))
    expect(oldHashes).toEqual(first.hashes)
    expect(newHashes).toEqual(second.hashes)
    expect(oldHashes[0]).not.toBe(newHashes[0])
    expect(oldHashes[1]).not.toBe(newHashes[1])

    await page.goto(`${deskUrl}/?screen=decisions`)
    await page.getByRole("button", { name: `${original.id} részletei`, exact: true }).click()
    const panel = page.getByRole("dialog", { name: "Döntés részletei" })
    for (const expected of [first.question, original.id, "Elfogadva változtatással", original.note]) {
      await expect(panel.getByText(expected, { exact: true })).toBeVisible()
    }
    await expect(panel.getByText(second.question, { exact: true })).toHaveCount(0)
    if (kind === "picture") {
      const shot = panel.getByRole("img")
      await expect(shot).toBeVisible()
      expect(await rendered(shot, () => shot.evaluate((img: HTMLImageElement) => img.naturalWidth), matches(390))).toBe(390)
      const originalFirst = new URL(`../../fixtures/prototype/media/${prototypePictures[0]}`, import.meta.url)
      const originalHash = digest(await readFile(originalFirst))
      const displayed = await shot.evaluate(async (img: HTMLImageElement) => {
        const response = await fetch(img.currentSrc)
        const bytes = await response.arrayBuffer()
        return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), (byte) =>
          byte.toString(16).padStart(2, "0")).join("")
      })
      expect(displayed).toBe(originalHash)
    } else {
      await expect(panel.getByRole("img")).toHaveCount(0)
    }
    await panel.getByRole("button", { name: "Tétel megnyitása" }).click()
    const navigation = { reviewId: first.reviewId, decisionId: original.id }
    await expect(page.getByTestId("navigation")).toHaveText(JSON.stringify(navigation))
    console.log(`${kind} archived hashes: ${oldHashes.join(", ")}; navigation: ${JSON.stringify(navigation)}`)
  })
}
