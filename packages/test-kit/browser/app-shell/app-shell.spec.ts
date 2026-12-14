import { mkdir, readFile, readdir } from "node:fs/promises"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, test } from "@playwright/test"
import type { Page, Request } from "@playwright/test"
import { startService } from "../../src/browser/service.ts"
import type { StartedService } from "../../src/browser/service.ts"
import { goldenFile, isPrototypeGolden, isRecord } from "./golden.ts"
import type { PrototypeGolden } from "./golden.ts"
import {
  chooseTheme,
  collapseSidebar,
  expandSidebar,
  focusMenuButtonByKeyboard,
  hoverTooltip,
  menuButtons,
  readCollapsedSidebar,
  readGroupLabels,
  readPreview,
  readSelectedRow,
  readThemeTokens,
  readViewportOverflow,
  themeTokenNames,
  waitForSelection,
} from "./measure.ts"

const suiteFolder = fileURLToPath(new URL(".", import.meta.url))
const evidenceFolder = fileURLToPath(new URL("../../../../docs/evidence/issue-36/", import.meta.url))
const instantFile = new URL("../../fixtures/prototype/instant.txt", import.meta.url)
const snapshotFile = new URL("../../fixtures/prototype/snapshot.json", import.meta.url)
const webFolder = new URL("../../../../apps/web/", import.meta.url)
const prototypeFolder = new URL("../../../../docs/prototype/src/components/ui/", import.meta.url)
const listViewport = 'section[aria-label="Várakozók"] [data-slot="scroll-area-viewport"]'
const previewViewport = 'section[aria-label="Előnézet"] [data-slot="scroll-area-viewport"]'

interface ServeLine {
  readonly url: string
}

function isServeLine(value: unknown): value is ServeLine {
  if (typeof value !== "object" || value === null) return false
  const entries = Object.entries(value)
  return typeof entries.find(([key]) => key === "url")?.[1] === "string"
}

interface FixtureReview {
  readonly id: string
  readonly status: string
}

function waitingReviewIds(snapshot: unknown): string[] {
  if (!isRecord(snapshot)) throw new Error("the fixture snapshot is not an object")
  const reviews = Object.entries(snapshot).find(([key]) => key === "reviews")?.[1]
  if (!Array.isArray(reviews)) throw new Error("the fixture snapshot has no reviews")
  return reviews
    .filter((review): review is FixtureReview => {
      if (!isRecord(review)) return false
      const id = Object.entries(review).find(([key]) => key === "id")?.[1]
      const status = Object.entries(review).find(([key]) => key === "status")?.[1]
      return typeof id === "string" && typeof status === "string"
    })
    .filter((review) => review.status === "waiting-user")
    .map((review) => review.id)
}

function isEventsRequest(request: Request): boolean {
  return new URL(request.url()).pathname === "/api/events"
}

let service: StartedService
let deskUrl: string
let golden: PrototypeGolden
let instant: string

test.beforeAll(async () => {
  service = await startService("packages/test-kit/fixtures/prototype/serve.ts")
  if (!isServeLine(service.line)) throw new Error(`unexpected serve line: ${JSON.stringify(service.line)}`)
  deskUrl = service.line.url
  const goldenRaw: unknown = JSON.parse(await readFile(goldenFile, "utf8"))
  if (!isPrototypeGolden(goldenRaw)) throw new Error("the prototype golden is malformed")
  golden = goldenRaw
  instant = (await readFile(instantFile, "utf8")).trim()
  await mkdir(evidenceFolder, { recursive: true })
})

test.afterAll(async () => {
  await service.stop()
})

async function openDesk(page: Page, colorScheme: "light" | "dark"): Promise<void> {
  await page.emulateMedia({ colorScheme })
  await page.clock.install({ time: instant })
  await page.goto(deskUrl)
  await page.waitForSelector('section[aria-label="Várakozók"] [data-slot="item-title"]')
}

test("loads the waiting queue from the fixture server without bundled sample data", async ({ page }) => {
  const eventsRequested = page.waitForRequest(isEventsRequest)
  await openDesk(page, "light")
  await eventsRequested

  const waitingIds = waitingReviewIds(JSON.parse(await readFile(snapshotFile, "utf8")))
  const renderedIds = await page.evaluate(() =>
    [...document.querySelectorAll('section[aria-label="Várakozók"] [id^="inbox-row-"]')].map(
      (row) => (row instanceof HTMLElement ? row.id.slice("inbox-row-".length) : "")
    )
  )
  expect(renderedIds).toHaveLength(waitingIds.length)
  expect([...renderedIds].sort()).toEqual([...waitingIds].sort())
  expect(await readGroupLabels(page)).toEqual(golden.light.groupLabels)
  await expect(page.getByRole("button", { name: "Új tétel érkezése (demó)" })).toHaveCount(0)

  const indexHtml = await (await page.request.get(`${deskUrl}/`)).text()
  const scripts = [...indexHtml.matchAll(/src="([^"]+\.js)"/g)]
    .map((match) => match[1])
    .filter((script): script is string => script !== undefined)
  expect(scripts.length).toBeGreaterThan(0)
  // Bundled sample data would carry the fixture titles and the prototype arrival control.
  const forbidden = [
    "sample-data",
    "Új tétel érkezése",
    golden.light.firstRow.title,
    golden.light.selectedAfterJ.title,
    golden.light.preview.question,
  ]
  for (const script of scripts) {
    const body = await (await page.request.get(new URL(script, `${deskUrl}/`).toString())).text()
    for (const value of forbidden) {
      expect(body.includes(value), `the served bundle contains ${value}`).toBe(false)
    }
  }
})

test("matches the prototype shell in light theme after one J press", async ({ page }) => {
  await openDesk(page, "light")
  const tokens = await readThemeTokens(page)
  expect(tokens).toEqual(golden.light.tokens)
  for (const name of ["--primary", "--background", "--sidebar"] as const) {
    test.info().annotations.push({ type: "token", description: `light ${name}: ${tokens[name]}` })
    console.log(`light token ${name}: ${tokens[name]}`)
  }
  const firstRow = await readSelectedRow(page)
  expect(firstRow).toEqual(golden.light.firstRow)
  await page.keyboard.press("j")
  await waitForSelection(page, firstRow.id)
  expect(await readSelectedRow(page)).toEqual(golden.light.selectedAfterJ)
  expect(await readPreview(page)).toEqual(golden.light.preview)
  // The three main menu buttons precede the issue buttons of the second group.
  const expandedLabels: string[] = []
  const expandedButtons = menuButtons(page)
  expect(await expandedButtons.count()).toBeGreaterThanOrEqual(3)
  for (let index = 0; index < 3; index++) {
    expandedLabels.push(((await expandedButtons.nth(index).textContent()) ?? "").trim())
  }
  expect(expandedLabels).toEqual(["Várakozók", "Döntések", "Beküldések"])
  await page.screenshot({ path: join(evidenceFolder, "shell-light.png") })

  await collapseSidebar(page)
  const sidebar = await readCollapsedSidebar(page)
  expect(sidebar).toEqual(golden.sidebar.light)
  expect(sidebar.containerClientWidth).toBe(47)
  const buttons = menuButtons(page)
  expect(await buttons.count()).toBe(3)
  const tooltips: string[] = []
  for (let index = 0; index < await buttons.count(); index++) {
    tooltips.push(await hoverTooltip(page, buttons.nth(index)))
  }
  expect(tooltips).toEqual(["Várakozók", "Döntések", "Beküldések"])
  expect(tooltips).toEqual(golden.sidebar.tooltips)
  await hoverTooltip(page, buttons.first())
  await page.screenshot({ path: join(evidenceFolder, "sidebar-icons.png") })
  await page.mouse.move(0, 0)
  await expandSidebar(page)
  await focusMenuButtonByKeyboard(page)
  expect(await page.locator('[data-slot="tooltip-content"]').count()).toBe(
    golden.sidebar.expandedFocusTooltipCount
  )
})

test("matches the prototype shell in dark theme after choosing Sötét", async ({ page }) => {
  await openDesk(page, "light")
  await page.reload()
  await page.waitForSelector('section[aria-label="Várakozók"] [data-slot="item-title"]')
  await chooseTheme(page, "Sötét")
  const tokens = await readThemeTokens(page)
  expect(tokens).toEqual(golden.dark.tokens)
  for (const name of ["--primary", "--background", "--sidebar"] as const) {
    test.info().annotations.push({ type: "token", description: `dark ${name}: ${tokens[name]}` })
    console.log(`dark token ${name}: ${tokens[name]}`)
  }
  expect(await readSelectedRow(page)).toEqual(golden.dark.firstRow)
  expect(await readPreview(page)).toEqual(golden.dark.preview)
  await page.screenshot({ path: join(evidenceFolder, "shell-dark.png") })

  await collapseSidebar(page)
  const sidebar = await readCollapsedSidebar(page)
  expect(sidebar).toEqual(golden.sidebar.dark)
  expect(sidebar.containerClientWidth).toBe(47)
  const buttons = menuButtons(page)
  expect(await buttons.count()).toBe(3)
  const tooltips: string[] = []
  for (let index = 0; index < await buttons.count(); index++) {
    tooltips.push(await hoverTooltip(page, buttons.nth(index)))
  }
  expect(tooltips).toEqual(golden.sidebar.tooltips)
})

test("switches the shared tokens with the system colour preference", async ({ page }) => {
  await openDesk(page, "light")
  await chooseTheme(page, "Rendszer")
  await page.emulateMedia({ colorScheme: "dark" })
  await page.waitForFunction(() => document.documentElement.classList.contains("dark"))
  const darkTokens = await readThemeTokens(page)
  expect(darkTokens).toEqual(golden.system.darkTokens)
  expect(darkTokens).toEqual(golden.dark.tokens)
  await page.emulateMedia({ colorScheme: "light" })
  await page.waitForFunction(() => !document.documentElement.classList.contains("dark"))
  const lightTokens = await readThemeTokens(page)
  expect(lightTokens).toEqual(golden.system.lightTokens)
  expect(lightTokens).toEqual(golden.light.tokens)
})

test("scrolls the overflowing queue inside the shadcn scroll area without moving the page", async ({ page }) => {
  await openDesk(page, "light")
  const list = await readViewportOverflow(page, listViewport)
  expect(list.scrollHeight).toBeGreaterThan(list.clientHeight)
  // The queue content wraps the session label, which the owner decided shows the session id
  // instead of the prototype's session name, so the bounds match and the content height
  // legitimately differs by the wrapped badge lines.
  expect(list.clientHeight).toBe(golden.scroll.list.clientHeight)
  const preview = await readViewportOverflow(page, previewViewport)
  expect(preview.clientHeight).toBe(golden.scroll.preview.clientHeight)
  // The app scroller carries the shadcn scrollbar view and hides its own native scrollbar.
  const scroller = await page.evaluate((selector: string) => {
    const viewport = document.querySelector(selector)
    if (!(viewport instanceof HTMLElement)) throw new Error(`no scroll viewport: ${selector}`)
    const area = viewport.closest('[data-slot="scroll-area"]')
    if (!(area instanceof HTMLElement)) throw new Error("no scroll area around the viewport")
    const scrollbar = area.querySelector('[data-slot="scroll-area-scrollbar"]')
    return {
      overflowY: getComputedStyle(viewport).overflowY,
      nativeScrollbar: viewport.offsetWidth - viewport.clientWidth,
      hasScrollbarView: scrollbar !== null,
    }
  }, listViewport)
  expect(scroller.overflowY).toBe("scroll")
  expect(scroller.nativeScrollbar).toBe(0)
  expect(scroller.hasScrollbarView).toBe(true)

  const before = await page.evaluate(() => ({
    pageScrollTop: document.scrollingElement?.scrollTop ?? 0,
    pageScrollHeight: document.scrollingElement?.scrollHeight ?? 0,
    pageClientHeight: document.scrollingElement?.clientHeight ?? 0,
    headerTop: document.querySelector("header")?.getBoundingClientRect().top ?? null,
  }))
  await page.mouse.move(500, 450)
  await page.mouse.wheel(0, 400)
  await page.waitForFunction((selector: string) => {
    const viewport = document.querySelector(selector)
    return viewport instanceof HTMLElement && viewport.scrollTop > 0
  }, listViewport)
  const after = await page.evaluate(() => ({
    pageScrollTop: document.scrollingElement?.scrollTop ?? 0,
    headerTop: document.querySelector("header")?.getBoundingClientRect().top ?? null,
  }))
  const scrolled = await readViewportOverflow(page, listViewport)
  expect(scrolled.scrollTop).toBeGreaterThan(0)
  expect(after.pageScrollTop).toBe(before.pageScrollTop)
  expect(after.headerTop).toBe(before.headerTop)
  expect(before.pageScrollHeight).toBeLessThanOrEqual(before.pageClientHeight)
})

test("scrolls the framed html natively inside the frame", async ({ page }) => {
  await page.route(`${deskUrl}/probe/**`, (route) => {
    const name = new URL(route.request().url()).pathname.replace(/^\/probe\//, "")
    return route.fulfill({ path: join(suiteFolder, name) })
  })
  await page.goto(`${deskUrl}/probe/frame-host.html`)
  const frame = page.frames().find((candidate) => candidate.url().includes("overflow-frame.html"))
  if (frame === undefined) throw new Error("the frame did not load")
  await frame.waitForSelector("#frame-end")

  // Headless Chrome reports the reserved gutter in the body box, so the native scrollbar
  // space shows as the difference between the viewport and the body box.
  const framed = await frame.evaluate(() => {
    if (!(document.body instanceof HTMLElement)) throw new Error("the framed page has no body")
    return {
      scrollHeight: document.documentElement.scrollHeight,
      clientHeight: document.documentElement.clientHeight,
      scrollbarWidth: window.innerWidth - document.body.clientWidth,
    }
  })
  expect(framed.scrollHeight).toBeGreaterThan(framed.clientHeight)
  expect(framed.scrollbarWidth).toBeGreaterThan(0)

  await page.mouse.move(720, 450)
  await page.mouse.wheel(0, 300)
  await frame.waitForFunction(() => window.scrollY > 0)
  const hostScrollTop = await page.evaluate(() => document.scrollingElement?.scrollTop ?? 0)
  expect(hostScrollTop).toBe(0)
})

test("binds the ui sources to the shadcn registries with one token set for both themes", async ({ page }) => {
  const config: unknown = JSON.parse(await readFile(new URL("components.json", webFolder), "utf8"))
  if (!isRecord(config)) throw new Error("components.json is not an object")
  const style = Object.entries(config).find(([key]) => key === "style")?.[1]
  const registries = Object.entries(config).find(([key]) => key === "registries")?.[1]
  expect(style).toBe("base-nova")
  if (!isRecord(registries)) throw new Error("no registries entry")
  expect(Object.entries(registries).find(([key]) => key === "@diceui")?.[1]).toBe(
    "https://diceui.com/r/{style}/{name}.json"
  )

  const appSidebar = await readFile(new URL("src/components/app-sidebar.tsx", webFolder), "utf8")
  const collapsibleLine = appSidebar.slice(0, appSidebar.indexOf('collapsible="icon"')).split("\n").length
  expect(appSidebar).toContain('collapsible="icon"')
  test.info().annotations.push({
    type: "source",
    description: `apps/web/src/components/app-sidebar.tsx:${String(collapsibleLine)} collapsible="icon", the official sidebar-07 block`,
  })

  const shellComponents = ["sidebar", "breadcrumb", "separator", "scroll-area", "tooltip", "toggle-group"]
  const appFiles = await readdir(new URL("src/", webFolder), { recursive: true })
  const uiImports = new Set<string>()
  for (const name of appFiles) {
    if (!name.endsWith(".tsx")) continue
    const contents = await readFile(new URL(`src/${name}`, webFolder), "utf8")
    for (const match of contents.matchAll(/from "@\/components\/ui\/([a-z-]+)"/g)) {
      const imported = match[1]
      if (imported !== undefined) uiImports.add(imported)
    }
  }
  expect(uiImports.size).toBeGreaterThan(0)
  for (const name of uiImports) {
    const file = await readFile(new URL(`src/components/ui/${name}.tsx`, webFolder), "utf8")
    expect(file.length).toBeGreaterThan(0)
  }
  for (const name of shellComponents) {
    expect(uiImports.has(name), `the app does not import the registry component ${name}`).toBe(true)
    const product = await readFile(new URL(`src/components/ui/${name}.tsx`, webFolder), "utf8")
    const prototype = await readFile(new URL(`${name}.tsx`, prototypeFolder), "utf8")
    expect(product).toBe(prototype)
    expect(product).toMatch(/className/)
    expect(product).toMatch(/(?:\bflex|bg-|text-|size-|rounded-)/)
  }
  for (const name of ["compare-slider", "media-player"]) {
    const dice = await readFile(new URL(`src/components/ui/${name}.tsx`, webFolder), "utf8")
    expect(dice.length).toBeGreaterThan(0)
    test.info().annotations.push({
      type: "source",
      description: `apps/web/src/components/ui/${name}.tsx, installed from the @diceui registry entry of components.json`,
    })
  }

  const css = await readFile(new URL("src/index.css", webFolder), "utf8")
  const rootBlock = css.slice(css.indexOf(":root {"), css.indexOf("}", css.indexOf(":root {")))
  const darkBlock = css.slice(css.indexOf(".dark {"), css.indexOf("}", css.indexOf(".dark {")))
  const rootNames = [...rootBlock.matchAll(/--[\w-]+(?=\s*:)/g)].map((match) => match[0])
  const darkNames = [...darkBlock.matchAll(/--[\w-]+(?=\s*:)/g)].map((match) => match[0])
  // The dark theme redefines the shared tokens; it adds no name of its own.
  for (const name of new Set(darkNames)) {
    expect(rootNames).toContain(name)
  }
  for (const name of themeTokenNames) {
    expect(rootNames).toContain(name)
    expect(darkNames).toContain(name)
  }
  test.info().annotations.push({
    type: "source",
    description: `apps/web/src/index.css defines ${String(new Set(rootNames).size)} shared token names in :root and .dark`,
  })

  await openDesk(page, "light")
  const lightTokens = await readThemeTokens(page)
  await chooseTheme(page, "Sötét")
  const darkTokens = await readThemeTokens(page)
  for (const name of ["--primary", "--background", "--sidebar"] as const) {
    test.info().annotations.push({
      type: "token",
      description: `computed ${name} light: ${lightTokens[name]}, dark: ${darkTokens[name]}`,
    })
  }
})
