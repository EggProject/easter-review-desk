import { createServer } from "node:http"
import type { Server } from "node:http"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import { chromium } from "@playwright/test"
import {
  collapseSidebar,
  expandSidebar,
  focusMenuButtonByKeyboard,
  hoverTooltip,
  menuButtons,
  readCollapsedSidebar,
  readGroupLabels,
  readPreview,
  readScrollGeometry,
  readSelectedRow,
  readThemeTokens,
  readViewportOverflow,
  waitForSelection,
  wheelQueue,
  chooseTheme,
} from "./measure.ts"
import { goldenFile, type PrototypeGolden } from "./golden.ts"

const command =
  "node packages/test-kit/browser/app-shell/record-prototype.ts inside the pinned browser image, after npm ci and npm run build in docs/prototype"

const prototypeIndex = new URL("../../../../docs/prototype/dist/index.html", import.meta.url)
const listViewport = 'section[aria-label="Várakozók"] [data-slot="scroll-area-viewport"]'
const previewViewport = 'section[aria-label="Előnézet"] [data-slot="scroll-area-viewport"]'

function startServer(html: Buffer): Promise<Server> {
  const server = createServer((_request, response) => {
    response.setHeader("content-type", "text/html; charset=utf-8")
    response.end(html)
  })
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      resolve(server)
    })
  })
}

function serverUrl(server: Server): string {
  const address = server.address()
  if (address === null || typeof address === "string") throw new Error("no server address")
  return `http://127.0.0.1:${String(address.port)}`
}

async function record(): Promise<PrototypeGolden> {
  const html = await readFile(prototypeIndex)
  const server = await startServer(html)
  const browser = await chromium.launch()
  try {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 2,
      locale: "hu-HU",
      timezoneId: "Europe/Budapest",
    })
    const page = await context.newPage()
    await page.emulateMedia({ colorScheme: "dark" })
    await page.goto(serverUrl(server))
    await page.waitForSelector('section[aria-label="Várakozók"] [data-slot="item-title"]')
    await chooseTheme(page, "Világos")

    const firstRow = await readSelectedRow(page)
    const groupLabels = await readGroupLabels(page)
    const lightTokens = await readThemeTokens(page)
    await page.keyboard.press("j")
    await waitForSelection(page, firstRow.id)
    const selectedAfterJ = await readSelectedRow(page)
    const preview = await readPreview(page)
    const list = await readViewportOverflow(page, listViewport)
    const previewOverflow = await readViewportOverflow(page, previewViewport)
    await wheelQueue(page, listViewport)
    const scroll = { list, preview: previewOverflow, geometry: await readScrollGeometry(page, listViewport) }

    await collapseSidebar(page)
    const lightSidebar = await readCollapsedSidebar(page)
    const buttons = menuButtons(page)
    const tooltips: string[] = []
    for (let index = 0; index < await buttons.count(); index++) {
      tooltips.push(await hoverTooltip(page, buttons.nth(index)))
    }
    await page.mouse.move(0, 0)
    await expandSidebar(page)
    await focusMenuButtonByKeyboard(page)
    const expandedFocusTooltipCount = await page.locator('[data-slot="tooltip-content"]').count()

    await page.emulateMedia({ colorScheme: "light" })
    await page.reload()
    await page.waitForSelector('section[aria-label="Várakozók"] [data-slot="item-title"]')
    await chooseTheme(page, "Sötét")
    const darkFirstRow = await readSelectedRow(page)
    const darkPreview = await readPreview(page)
    const darkTokens = await readThemeTokens(page)
    await collapseSidebar(page)
    const darkSidebar = await readCollapsedSidebar(page)
    await hoverTooltip(page, menuButtons(page).first())
    await page.mouse.move(0, 0)
    await expandSidebar(page)

    await chooseTheme(page, "Sötét")
    await chooseTheme(page, "Rendszer")
    await page.emulateMedia({ colorScheme: "dark" })
    await page.waitForFunction(() => document.documentElement.classList.contains("dark"))
    const darkTokensFromSystem = await readThemeTokens(page)
    await page.emulateMedia({ colorScheme: "light" })
    await page.waitForFunction(() => !document.documentElement.classList.contains("dark"))
    const lightTokensFromSystem = await readThemeTokens(page)
    await context.close()

    return {
      recordedWith: command,
      viewport: { width: 1440, height: 900, deviceScaleFactor: 2 },
      light: { firstRow, groupLabels, selectedAfterJ, preview, tokens: lightTokens },
      dark: { firstRow: darkFirstRow, preview: darkPreview, tokens: darkTokens },
      system: { darkTokens: darkTokensFromSystem, lightTokens: lightTokensFromSystem },
      sidebar: { light: lightSidebar, dark: darkSidebar, tooltips, expandedFocusTooltipCount },
      scroll,
    }
  } finally {
    await browser.close()
    server.close()
  }
}

const golden = await record()
await mkdir(new URL("./", goldenFile), { recursive: true })
await writeFile(goldenFile, `${JSON.stringify(golden, null, 2)}\n`)
console.log(JSON.stringify(golden, null, 2))
