import { execFileSync } from "node:child_process"
import { copyFile, mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, test as base, type APIRequestContext, type Page } from "@playwright/test"
import { Schema } from "effect"
import { Submission } from "@easter-review-desk-mcp/contract/domain/submission"
import { SubmitRequest } from "@easter-review-desk-mcp/contract/http/submissions/requests"
import { compilerRuntimeAliasSource } from "../../src/browser/compiler-runtime-alias.ts"
import { startService } from "../../src/browser/service.ts"

const decodeService = Schema.decodeUnknownSync(Schema.Struct({ url: Schema.String }))
const decodeInput = Schema.decodeUnknownSync(SubmitRequest)
const decodeSubmission = Schema.decodeUnknownSync(Submission)

export async function buildScreen(folder: string) {
  const web = fileURLToPath(new URL("../../../../apps/web/", import.meta.url))
  const source = join(web, "src")
  const config = join(folder, "vite.config.mts")
  await Promise.all([
    symlink(join(web, "node_modules"), join(folder, "node_modules")),
    copyFile(new URL("fixture-entry.jsx", import.meta.url), join(folder, "fixture-entry.jsx")),
    writeFile(join(folder, "index.html"), `<!doctype html>
<html lang="hu"><meta charset="utf-8"><title>Beküldések</title>
<div id="root"></div><script type="module" src="/fixture-entry.jsx"></script></html>`),
    writeFile(join(folder, "fixture.css"), `@import ${JSON.stringify(join(source, "index.css"))};
@source ${JSON.stringify(source)};
`),
    writeFile(config, `import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import tailwind from "@tailwindcss/vite"
import { webBuildConfig } from ${JSON.stringify(fileURLToPath(new URL("../../../../apps/web/src/build-options.ts", import.meta.url)))}
export default defineConfig(({ command }) => ({
  ...webBuildConfig(command, react(), tailwind()),
  base: "/screen/",
  resolve: { alias: [
    { find: "@", replacement: ${JSON.stringify(source)} },
    ${compilerRuntimeAliasSource},
  ] },
}))
`),
  ])
  execFileSync(process.execPath, [
    join(web, "node_modules/vite/bin/vite.js"), "build", folder, "--config", config,
  ], { cwd: web, stdio: "inherit" })
  return join(folder, "dist")
}

async function seed(request: APIRequestContext, url: string, bothPictures: boolean) {
  async function submit(data: typeof SubmitRequest.Type) {
    const response = await request.post(`${url}/api/submissions/`, { data })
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

export async function evidence(page: Page, name: string) {
  const folder = fileURLToPath(new URL("../../../../docs/evidence/issue-63/", import.meta.url))
  await mkdir(folder, { recursive: true })
  await page.screenshot({ path: join(folder, `${name}.png`), animations: "disabled" })
}

export async function openScreen(page: Page, url: string, dist: string, sentAt: string) {
  await page.route(`${url}/screen/index.html`, (route) => route.fulfill({ path: join(dist, "index.html") }))
  await page.route(`${url}/screen/assets/*`, (route) => {
    const name = new URL(route.request().url()).pathname.split("/").at(-1)
    if (!name) throw new Error("Missing screen asset")
    return route.fulfill({ path: join(dist, "assets", name) })
  })
  await page.clock.setFixedTime(Date.parse(sentAt) + 25 * 60_000)
  await page.goto(`${url}/screen/index.html`)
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
