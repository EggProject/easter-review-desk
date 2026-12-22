import { receivePage } from "../../../../scripts/browser/receive-page.mts"
import { suite as screen } from "./config.ts"
import { submissionsRoutes } from "@easter-review-desk/contract/http/submissions/group"
import { mkdir, mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, type APIRequestContext, type Page } from "@playwright/test"
import { test as base } from "../../src/browser/pinned-theme.ts"
import { Schema } from "effect"
import { Submission } from "@easter-review-desk/contract/domain/submission"
import { SubmitRequest } from "@easter-review-desk/contract/http/submissions/requests"
import { startService } from "../../src/browser/service.ts"

const decodeService = Schema.decodeUnknownSync(Schema.Struct({ url: Schema.String }))
const decodeInput = Schema.decodeUnknownSync(SubmitRequest)
const decodeSubmission = Schema.decodeUnknownSync(Submission)

export async function buildScreen(folder: string) {
  return receivePage("submissions", folder)
}

async function seed(request: APIRequestContext, url: string, bothPictures: boolean) {
  async function submit(data: typeof SubmitRequest.Type) {
    const response = await request.post(`${url}${submissionsRoutes.submit}/`, { data })
    expect(response.status(), await response.text()).toBe(200)
    return decodeSubmission(await response.json())
  }
  const response = await request.get(`${url}/probe/cart`)
  expect(response.status()).toBe(200)
  const sample = decodeInput(await response.json())
  const [first, second] = sample.marks
  if (!first || !second) throw new Error("Missing the cart image inputs")
  const checkoutNote = "A szállítási díj nem elég feltűnő."
  const summaryNote = "A végösszeg túl közel van a gombhoz."
  await submit({
    pageTitle: "Termékek", pageUrl: "https://shop.example/termekek",
    issueKey: "SHOP-101", marks: [{ ...second, note: "A termékkártyán túl kicsi az ár." }],
  })
  await submit({
    pageTitle: "Összesítés", pageUrl: "https://shop.example/osszesites",
    marks: [{ ...second, note: summaryNote }],
  })
  const checkout = await submit({
    pageTitle: "Pénztár", pageUrl: "https://shop.example/penztar",
    marks: [{ ...second, note: checkoutNote }],
  })
  const marks = bothPictures ? [first, { ...second, note: summaryNote }] : [first]
  const cart = await submit({ ...sample, marks })
  return { cart, checkout, marks, checkoutNote }
}

export async function evidence(evidenceUrl: URL, page: Page, name: string) {
  const folder = fileURLToPath(evidenceUrl)
  await mkdir(folder, { recursive: true })
  await page.screenshot({ path: join(folder, `${name}.png`), animations: screen.animations })
}

export async function openScreen(page: Page, url: string, dist: string, sentAt: string) {
  await page.route(`${url}${screen.screenBase}index.html`, (route) => route.fulfill({ path: join(dist, "index.html") }))
  await page.route(`${url}${screen.screenBase}assets/*`, (route) => {
    const name = new URL(route.request().url()).pathname.split("/").at(-1)
    if (!name) throw new Error("Missing screen asset")
    return route.fulfill({ path: join(dist, "assets", name) })
  })
  await page.clock.setFixedTime(Date.parse(sentAt) + screen.ageMinutes * 60_000)
  await page.goto(`${url}${screen.screenBase}index.html`)
}

type SubmissionsFixture = Awaited<ReturnType<typeof seed>> & { url: string }

export const test = base.extend<{ submissions: SubmissionsFixture; bothPictures: boolean }>({
  bothPictures: false,
  submissions: async ({ page, request, bothPictures }, use) => {
    const folder = await mkdtemp(join(tmpdir(), "submissions-screen-"))
    try {
      const dist = await buildScreen(folder)
      const serverEntry = fileURLToPath(new URL("../../../../apps/server/test/submissions/serve.ts", import.meta.url))
      const server = await startService(serverEntry)
      try {
        const { url } = decodeService(server.line)
        const data = await seed(request, url, bothPictures)
        await openScreen(page, url, dist, data.cart.sentAt)
        await use({ url, ...data })
      } finally {
        try {
          await page.close()
        } finally {
          await server.stop()
        }
      }
    } finally {
      await rm(folder, { recursive: true, force: true })
    }
  },
})
