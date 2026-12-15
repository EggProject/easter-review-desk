import { createHash } from "node:crypto"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { expect, test } from "@playwright/test"
import { Predicate, Schema } from "effect"
import { startService } from "../../src/browser/service.ts"
import { buildProbe } from "./bundle.ts"

const probeLine = Schema.decodeUnknownSync(Schema.Struct({ url: Schema.String }))
const input = Schema.decodeUnknownSync(Schema.Struct({
  marks: Schema.NonEmptyArray(Schema.Struct({
    note: Schema.String,
    picture: Schema.Struct({ src: Schema.String }),
  })),
}))
const saved = Schema.decodeUnknownSync(Schema.Struct({
  id: Schema.String,
  issueKey: Schema.optional(Schema.String),
  sessionId: Schema.optional(Schema.String),
}))
const targets = { issueKey: "SHOP-101", sessionId: "s-coord" }

test.use({ viewport: { width: 1440, height: 900 } })

test("moves a committed cart submission on SSE and confirms the same stored grouping after reconnect", async ({ page }) => {
  const folder = await mkdtemp(join(tmpdir(), "submission-browser-"))
  try {
    const dist = await buildProbe(folder)
    const service = await startService("apps/server/test/submissions/serve.ts")
    try {
      const { url } = probeLine(service.line)
      await page.route(`${url}/probe/index.html`, (route) => route.fulfill({ path: join(dist, "index.html") }))
      await page.route(`${url}/probe/assets/*`, (route) => {
        const name = new URL(route.request().url()).pathname.split("/").at(-1)
        if (!Predicate.isString(name)) throw new Error("Missing probe asset")
        return route.fulfill({ path: join(dist, "assets", name) })
      })
      const errors: string[] = []
      page.on("pageerror", (error) => { errors.push(error.message) })
      page.on("console", (message) => {
        if (message.type() === "error") errors.push(message.text())
      })
      await page.goto(`${url}/probe/index.html`)
      const view = page.getByRole("main")
      await expect(view).toHaveAttribute("data-snapshots", "1")
      const sessionRegion = page.getByRole("region", { name: "Munkamenetek", exact: true })
      const taskRegion = page.getByRole("region", { name: "Feladatok", exact: true })
      const listed = (region: typeof sessionRegion) => region.getByRole("listitem")
      await expect(listed(sessionRegion)).toHaveText(["s-w27"])
      await expect(listed(taskRegion)).toHaveText(["kosár árfelirat javítása"])
      const sample = await page.request.get(`${url}/probe/cart`)
      expect(sample.status()).toBe(200)
      const payload: unknown = await sample.json()
      const marks = input(payload).marks
      const hashes = marks.map(({ picture }) =>
        createHash("sha256").update(Buffer.from(picture.src.split(",")[1] ?? "", "base64")).digest("hex"))
      const creation = await page.request.post(`${url}/api/submissions/`, { data: payload })
      expect(creation.status()).toBe(200)
      const created = saved(await creation.json())
      const { id } = created
      expect(created).toStrictEqual({ id })
      const unassigned = page.getByRole("region", { name: "Nem hozzárendelt", exact: true })
      const assigned = page.getByRole("region", { name: "Hozzárendelt", exact: true })
      const card = page.locator(`[data-submission-id="${id}"]`)
      await expect(unassigned.locator(card)).toBeVisible()
      await expect(view).toHaveAttribute("data-updates", "1")
      await expect(card.locator("code")).toHaveText(hashes)

      const assignment = `${url}/api/submissions/${id}/assignment`
      const accepted = await page.request.patch(assignment, { data: targets })
      expect(accepted.status()).toBe(200)
      expect(saved(await accepted.json())).toStrictEqual({ id, ...targets })
      await expect(unassigned.locator(card)).toHaveCount(0)
      await expect(assigned.locator(card)).toBeVisible()
      await expect(view).toHaveAttribute("data-updates", "2")
      await expect(listed(sessionRegion)).toHaveText(["s-w27"])
      await expect(listed(taskRegion)).toHaveText(["kosár árfelirat javítása"])
      await expect(card.locator("figcaption")).toHaveText(marks.map(({ note }) => note))
      await expect(card.locator("code")).toHaveText(hashes)

      const refused = await page.request.patch(assignment, { data: { issueKey: "OTHER" } })
      expect(refused.status()).toBe(409)
      expect(await refused.json()).toStrictEqual({
        _tag: "SubmissionAssignmentRefused",
        reason: "already-assigned",
        message: "The submission is already assigned.",
      })
      await page.evaluate(() => { window.dispatchEvent(new Event("probe-reconnect")) })
      await expect(view).toHaveAttribute("data-snapshots", "2")
      await expect(view).toHaveAttribute("data-updates", "2")
      await expect(listed(sessionRegion)).toHaveText(["s-coord", "s-w27"])
      await expect(listed(taskRegion)).toHaveText(["SHOP-101", "kosár árfelirat javítása"])
      await expect(assigned.locator(card)).toBeVisible()
      await expect(unassigned.locator(card)).toHaveCount(0)
      await expect(card.locator("[data-slot=badge]")).toHaveText([targets.sessionId, targets.issueKey])
      await expect(card.locator("code")).toHaveText(hashes)
      await expect(card.getByRole("img").first()).toHaveJSProperty("naturalWidth", 390)
      expect(errors).toStrictEqual([])
    } finally {
      try {
        await page.close()
      } finally {
        await service.stop()
      }
    }
  } finally {
    await rm(folder, { recursive: true, force: true })
  }
})
