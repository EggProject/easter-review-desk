import { isServeLine } from "../../src/guards.ts"
import { assetUrl } from "../../../../scripts/browser/assets.ts"
import { rendered } from "../../src/browser/rendered.ts"
import { eventsRoutes } from "@easter-review-desk/contract/http/events/group"
import { evidenceUrl, suite } from "./config.ts"
import { mkdir, readFile } from "node:fs/promises"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { expect } from "@playwright/test"
import { test } from "../../src/browser/pinned-theme.ts"
import type { Page, Request } from "@playwright/test"
import { startService } from "../../src/browser/service.ts"
import type { StartedService } from "../../src/browser/service.ts"
import { expectCleanBundle, readFixture } from "./bundle.ts"
import { goldenFile, isPrototypeGolden } from "./golden.ts"
import type { PrototypeGolden } from "./golden.ts"
import type { ScrollGeometry } from "./measure.ts"
import { compareRegistrySource, compareShell, verifyProvenance } from "./provenance.ts"
import type { SourceEdit } from "./provenance.ts"
import {
  chooseTheme,
  collapseSidebar,
  expandSidebar,
  focusMenuButtonByKeyboard,
  hoverTooltip,
  klasszikusRules,
  menuButtons,
  readCollapsedSidebar,
  readGroupLabels,
  readPreview,
  readScrollGeometry,
  readSelectedRow,
  readThemeTokens,
  readViewportOverflow,
  themeTokenNames,
  waitForMode,
  waitForSelection,
  wheelQueue,
} from "./measure.ts"

const evidenceFolder = fileURLToPath(evidenceUrl(suite.shellEvidence))
const instantFile = new URL("../../fixtures/prototype/instant.txt", import.meta.url)
const listViewport = 'section[aria-label="Várakozók"] [data-slot="scroll-area-viewport"]'
const previewViewport = 'section[aria-label="Előnézet"] [data-slot="scroll-area-viewport"]'

function isEventsRequest(request: Request): boolean {
  return new URL(request.url()).pathname === eventsRoutes.stream
}

let service: StartedService | undefined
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
  await service?.stop()
})

async function openDesk(page: Page, colorScheme: "light" | "dark"): Promise<void> {
  await page.emulateMedia({ colorScheme })
  await page.clock.install({ time: instant })
  await page.goto(deskUrl)
  await page.waitForSelector('section[aria-label="Várakozók"] [data-slot="item-title"]')
}

test("loads the waiting queue from the fixture server without bundled sample data", async ({ page }) => {
  const eventsRequested = page.waitForRequest(isEventsRequest)
  await openDesk(page, suite.lightScheme)
  await eventsRequested

  const { waitingIds, forbidden } = await readFixture()
  const renderedIds = await page.evaluate(() =>
    [...document.querySelectorAll('section[aria-label="Várakozók"] [id^="inbox-row-"]')].map(
      (row) => (row instanceof HTMLElement ? row.id.slice("inbox-row-".length) : "")
    )
  )
  expect(renderedIds).toHaveLength(waitingIds.length)
  expect([...renderedIds].sort()).toEqual([...waitingIds].sort())
  expect(await readGroupLabels(page)).toEqual(golden.light.groupLabels)
  await expect(page.getByRole("button", { name: "Új tétel érkezése (demó)" })).toHaveCount(0)

  await expectCleanBundle(page.request, deskUrl, [...forbidden, golden.light.preview.question])
})

test("matches the prototype shell in light theme after one J press", async ({ page }) => {
  await openDesk(page, suite.darkScheme)
  await chooseTheme(page, "Világos")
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
  expect(golden.light.preview.images.length).toBeGreaterThan(0)
  // The three main menu buttons precede the issue buttons of the second group.
  const expandedButtons = menuButtons(page)
  expect(await expandedButtons.count()).toBeGreaterThanOrEqual(3)
  for (const [index, label] of ["Várakozók", "Döntések", "Beküldések"].entries()) {
    await expect(expandedButtons.nth(index).getByText(label, { exact: true })).toBeVisible()
  }
  await page.screenshot({ path: join(evidenceFolder, "shell-light.png") })

  await page.addStyleTag({ content: '* { transition-duration: 0s !important; }' })
  await collapseSidebar(page)
  const sidebar = await readCollapsedSidebar(page)
  expect(sidebar).toEqual(golden.sidebar.light)
  expect(sidebar.containerClientWidth).toBe(47)
  await expect(page.locator('[data-slot="sidebar-inner"]')).toHaveCSS("width", "47px")
  const buttons = menuButtons(page)
  expect(await buttons.count()).toBe(3)
  for (let index = 0; index < 3; index++) await expect(buttons.nth(index).locator("svg")).toBeVisible()
  const tooltips: string[] = []
  for (let index = 0; index < await buttons.count(); index++) {
    tooltips.push(await hoverTooltip(page, buttons.nth(index)))
  }
  expect(tooltips).toEqual(["Várakozók", "Döntések", "Beküldések"])
  expect(tooltips).toEqual(golden.sidebar.tooltips)
  await page.mouse.move(0, 0)
  await expect(page.locator('[data-slot="tooltip-content"]')).toHaveCount(0)
  await hoverTooltip(page, buttons.first())
  await expect(page.locator('[data-slot="tooltip-content"]:visible')).toHaveCount(1)
  await page.screenshot({ path: join(evidenceFolder, "sidebar-icons.png") })
  await page.mouse.move(0, 0)
  await expandSidebar(page)
  for (const [index, label] of ["Várakozók", "Döntések", "Beküldések"].entries()) {
    await expect(menuButtons(page).nth(index).getByText(label, { exact: true })).toBeVisible()
  }
  await focusMenuButtonByKeyboard(page)
  expect(await page.locator('[data-slot="tooltip-content"]').count()).toBe(
    golden.sidebar.expandedFocusTooltipCount
  )
})

test("matches the prototype shell in dark theme after choosing Sötét", async ({ page }) => {
  await openDesk(page, suite.lightScheme)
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
  expect(golden.dark.preview.images.length).toBeGreaterThan(0)
  await page.screenshot({ path: join(evidenceFolder, "shell-dark.png") })

  await collapseSidebar(page)
  const sidebar = await readCollapsedSidebar(page)
  expect(sidebar).toEqual(golden.sidebar.dark)
  expect(sidebar.containerClientWidth).toBe(47)
  await expect(page.locator('[data-slot="sidebar-inner"]')).toHaveCSS("width", "47px")
  const buttons = menuButtons(page)
  expect(await buttons.count()).toBe(3)
  for (let index = 0; index < 3; index++) await expect(buttons.nth(index).locator("svg")).toBeVisible()
  const tooltips: string[] = []
  for (let index = 0; index < await buttons.count(); index++) {
    tooltips.push(await hoverTooltip(page, buttons.nth(index)))
  }
  expect(tooltips).toEqual(golden.sidebar.tooltips)
})

test("switches the shared tokens with the system colour preference", async ({ page }) => {
  await openDesk(page, suite.lightScheme)
  await chooseTheme(page, "Sötét")
  await chooseTheme(page, "Rendszer")
  expect(await readThemeTokens(page)).toEqual(golden.system.lightTokens)
  await page.emulateMedia({ colorScheme: suite.darkScheme })
  await waitForMode(page, suite.darkScheme)
  const darkTokens = await readThemeTokens(page)
  expect(darkTokens).toEqual(golden.system.darkTokens)
  expect(darkTokens).toEqual(golden.dark.tokens)
  await page.emulateMedia({ colorScheme: suite.lightScheme })
  await waitForMode(page, suite.lightScheme)
  const lightTokens = await readThemeTokens(page)
  expect(lightTokens).toEqual(golden.system.lightTokens)
  expect(lightTokens).toEqual(golden.light.tokens)
})

// Animations held at their first frame stay listed, so a short one cannot end before it is read.
async function holdAnimations(page: Page): Promise<void> {
  const protocol = await page.context().newCDPSession(page)
  await protocol.send("Animation.enable")
  await protocol.send("Animation.setPlaybackRate", { playbackRate: 0 })
  // Stand-ins with the classes of the spinners and of the skeleton.
  await page.evaluate(() => {
    for (const name of ["animate-spin", "animate-pulse"]) {
      const indicator = document.createElement("div")
      indicator.className = name
      document.body.append(indicator)
    }
  })
}

async function openPalette(page: Page) {
  await page.keyboard.press("ControlOrMeta+k")
  await expect(page.getByRole("dialog")).toBeVisible()
  return page.evaluate(() => document.getAnimations().map((animation) => {
    const target = animation.effect instanceof KeyframeEffect ? animation.effect.target : null
    const name = animation instanceof CSSAnimation ? animation.animationName
      : animation instanceof CSSTransition ? animation.transitionProperty : animation.id
    return `${target?.getAttribute("data-slot") ?? "indicator"} ${name}`
  }).sort())
}

test("animates only the loading indicators when a person asks for less motion", async ({ page }) => {
  await openDesk(page, suite.lightScheme)
  await holdAnimations(page)
  const indicators = ["indicator pulse", "indicator spin"]

  await page.emulateMedia({ reducedMotion: "reduce" })
  expect(await openPalette(page)).toEqual(indicators)
  await page.keyboard.press("ControlOrMeta+k")
  await expect(page.locator('[data-slot="dialog-content"], [data-slot="dialog-overlay"]')).toHaveCount(0)

  await page.emulateMedia({ reducedMotion: "no-preference" })
  expect(await openPalette(page)).toEqual(expect.arrayContaining(
    ["dialog-content enter", "dialog-overlay enter", ...indicators]))
})

function expectThumbRatio(geometry: ScrollGeometry, scene: string): void {
  const { scrollbar: [, trackTop, , trackHeight], thumb: [, thumbTop, , thumbHeight] } = geometry
  const { scrollHeight, clientHeight, scrollTop } = geometry
  expect(scrollHeight, `${scene} scroll height`).toBeGreaterThan(clientHeight)
  expect(scrollTop, `${scene} wheel offset`).toBe(400)
  const expectedHeight = trackHeight * clientHeight / scrollHeight
  const expectedTop = trackTop +
    scrollTop / (scrollHeight - clientHeight) * (trackHeight - thumbHeight)
  expect(
    Math.abs(thumbHeight - expectedHeight),
    `${scene} thumb height: ${String(thumbHeight)}, expected ${String(expectedHeight)}`
  ).toBeLessThanOrEqual(suite.thumbHeightTolerancePx)
  expect(
    Math.abs(thumbTop - expectedTop),
    `${scene} thumb top: ${String(thumbTop)}, expected ${String(expectedTop)}`
  ).toBeLessThanOrEqual(suite.thumbPositionTolerancePx)
}

test("scrolls the overflowing queue inside the shadcn scroll area without moving the page", async ({ page }) => {
  await checkQueueScroll(page, "Munkamenet")
})

test("keeps the original queue geometry with the prototype's shorter session label", async ({ page }) => {
  await checkQueueScroll(page, "Session")
})

async function checkQueueScroll(page: Page, sessionLabel: "Munkamenet" | "Session") {
  await openDesk(page, suite.lightScheme)
  await page.keyboard.press("j")
  await waitForSelection(page, golden.light.firstRow.id)
  expect(await readSelectedRow(page)).toEqual(golden.light.selectedAfterJ)

  // Only the control page changes the label. Both pages keep the language selector.
  const grouping = page.getByRole("group", { name: "Csoportosítás", exact: true })
  const session = grouping.getByRole("button", { name: "Munkamenet", exact: true })
  await expect(session).toBeVisible()
  const rows = await session.evaluate(async (button, label) => {
    await document.fonts.ready
    const text = button.firstChild
    const group = button.parentElement
    const waiting = group?.previousElementSibling
    const toolbar = group?.parentElement
    if (!(text instanceof Text) || text.nextSibling || !group || !waiting || !toolbar) {
      throw new Error("Missing session label or queue toggle groups")
    }
    if (label === "Session") text.data = label
    const first = waiting.getBoundingClientRect()
    const second = group.getBoundingClientRect()
    return {
      heights: [first.height, second.height],
      gap: getComputedStyle(toolbar).rowGap,
      offset: second.top - first.top,
    }
  }, sessionLabel)
  // At the reference width the translated group wraps by one 28px row and its 8px gap.
  const extraHeight = sessionLabel === "Munkamenet" ? 28 + 8 : 0
  expect(rows).toEqual({ heights: [28, 28], gap: "8px", offset: extraHeight })

  const list = await readViewportOverflow(page, listViewport)
  // Session ids can wrap differently from the prototype's names inside the scrolling content.
  expect(list.scrollHeight).toBeGreaterThan(list.clientHeight)
  expect(list.clientHeight).toBe(golden.scroll.list.clientHeight - extraHeight)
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
  await wheelQueue(page, listViewport)
  const after = await page.evaluate(() => ({
    pageScrollTop: document.scrollingElement?.scrollTop ?? 0,
    headerTop: document.querySelector("header")?.getBoundingClientRect().top ?? null,
  }))
  const scrollbar = page.locator('section[aria-label="Várakozók"] [data-slot="scroll-area-scrollbar"]')
  await expect(scrollbar).toBeVisible()
  const thumb = scrollbar.locator('[data-slot="scroll-area-thumb"]')
  await expect(thumb).toBeVisible()
  expect(await thumb.evaluate((element) => element.checkVisibility({ checkOpacity: true }))).toBe(true)
  const scrolled = await readScrollGeometry(page, listViewport)
  const reference = golden.scroll.geometry
  const belowToolbar = ([x, y, width, height]: ScrollGeometry["viewport"]) =>
    [x, y + extraHeight, width, height - extraHeight]
  expect(scrolled.viewport).toEqual(belowToolbar(reference.viewport))
  expect(scrolled.scrollbar).toEqual(belowToolbar(reference.scrollbar))
  expect([scrolled.thumb[0], scrolled.thumb[2]]).toEqual([reference.thumb[0], reference.thumb[2]])
  expectThumbRatio(scrolled, "product")
  expectThumbRatio(reference, "prototype")
  expect(after.pageScrollTop).toBe(before.pageScrollTop)
  expect(after.headerTop).toBe(before.headerTop)
  expect(before.pageScrollHeight).toBeLessThanOrEqual(before.pageClientHeight)
  await expect(grouping.getByRole("button", { name: sessionLabel, exact: true })).toBeVisible()
}

test("scrolls the framed html natively inside the frame", async ({ page }) => {
  await page.route(`${deskUrl}/probe/**`, async (route) => {
    const name = new URL(route.request().url()).pathname.replace(/^\/probe\//, "")
    return route.fulfill({ response: await route.fetch({ url: assetUrl("app-shell", name) }) })
  })
  await page.goto(`${deskUrl}/probe/frame-host.html`)
  expect(await page.locator("body").evaluate((body) => getComputedStyle(body).backgroundColor)).toBe("rgba(0, 0, 0, 0)")
  const iframe = page.locator('iframe[src="overflow-frame.html"]')
  const frame = iframe.contentFrame()
  await expect(frame.locator("#frame-end")).toBeAttached()

  // Headless Chrome reports the reserved gutter in the body box, so the native scrollbar
  // space shows as the difference between the viewport and the body box.
  const framed = await frame.locator("html").evaluate(() => {
    if (!(document.body instanceof HTMLElement)) throw new Error("the framed page has no body")
    return {
      scrollHeight: document.documentElement.scrollHeight,
      clientHeight: document.documentElement.clientHeight,
      scrollbarWidth: window.innerWidth - document.body.clientWidth,
      width: window.innerWidth,
      height: window.innerHeight,
    }
  })
  expect(framed.scrollHeight).toBeGreaterThan(framed.clientHeight)
  expect(framed.scrollbarWidth).toBeGreaterThan(0)

  const origin = await iframe.evaluate((element) => {
    const { left, top } = element.getBoundingClientRect()
    return { x: left + element.clientLeft, y: top + element.clientTop }
  })
  const clip = {
    x: origin.x + framed.width - framed.scrollbarWidth,
    y: origin.y,
    width: framed.scrollbarWidth,
    height: framed.height,
  }
  // Only scrollbar paint can change in this clipped strip when the frame scrolls.
  const initialPaint = await page.screenshot({ clip })
  await page.mouse.move(720, 450)
  await page.mouse.wheel(0, 300)
  expect(await rendered(frame.locator("html"), () => frame.locator("html").evaluate(() => window.scrollY), value => value > 0)).toBeGreaterThan(0)
  const scrolledPaint = await page.screenshot({ clip })
  expect(scrolledPaint.equals(initialPaint), "the native scrollbar thumb changes the painted gutter as it moves").toBe(false)
  const hostScrollTop = await page.evaluate(() => document.scrollingElement?.scrollTop ?? 0)
  expect(hostScrollTop).toBe(0)
})

test("binds the ui sources to the shadcn registries with one token set for both themes", async ({ page }) => {
  const provenSources = await verifyProvenance()

  const { light, dark } = await klasszikusRules(page)
  const rootNames = light.names
  const darkNames = dark.names
  // The dark theme redefines the shared tokens; it adds no name of its own.
  for (const name of new Set(darkNames)) {
    expect(rootNames).toContain(name)
  }
  for (const name of themeTokenNames) {
    expect(rootNames).toContain(name)
    expect(darkNames).toContain(name)
  }
  const sharedCount = new Set(darkNames).size
  for (const description of [
    ...provenSources,
    `Klasszikus defines ${String(sharedCount)} shared token names in light and dark mode`,
  ]) {
    test.info().annotations.push({ type: "source", description })
    console.log(`source: ${description}`)
  }

  await openDesk(page, suite.lightScheme)
  const lightTokens = await readThemeTokens(page)
  await chooseTheme(page, "Sötét")
  const darkTokens = await readThemeTokens(page)
  for (const name of ["--primary", "--background", "--sidebar"] as const) {
    const description = `computed ${name} light: ${lightTokens[name]}, dark: ${darkTokens[name]}`
    test.info().annotations.push({ type: "token", description })
    console.log(`token: ${description}`)
  }
})

test.describe("shell provenance guard", () => {
  for (const [component, source, original, changed] of [
    ["alert", "app", "text-danger-fg", "text-warning-fg"],
    ["field", "app", '"./label"', '"./separator"'],
    ["select", "app", "ChevronDownIcon", "ChevronUpIcon"],
    ["toggle", "app", "aria-pressed:ring-input", "aria-pressed:ring-border"],
    ["breadcrumb", "app", "ui.breadcrumb", "ui.more"],
    ["command", "app", "ui.suggestions", "ui.palette"],
    ["dialog", "app", "ui.close", "ui.more"],
    ["item", "app", "slot: ITEM_SLOT", 'slot: "group"'],
    ["media-player", "app", "video.playPause", "video.mute"],
    ["media-player", "app", "key={i18n.language}", 'key="fixed"'],
    ["media-player", "prototype", "value <= 1", "value < 1"],
    ["media-player", "prototype", "Play or pause", "Pause only"],
    ["sheet", "app", "ui.close", "ui.more"],
    ["sidebar", "app", "ui.mobileSidebar", "ui.sidebar"],
    ["progress", "app", "data-slot={PROGRESS_SLOT}", 'data-slot="progress-track"'],
    ["slider", "app", "data-slot={SLIDER_SLOT}", 'data-slot="slider-track"'],
    ["spinner", "app", "ui.loading", "ui.more"],
    ["toast", "app", "sonner.custom", "sonner.error"],
    ["toast", "prototype", "ToastPrimitive.createToastManager", "ToastPrimitive.Provider"],
  ] as const) {
    test(`rejects a changed ${source} ${component} source (${original})`, async () => {
      const path = `src/components/ui/${component}.tsx`
      await expect(compareRegistrySource(path, (side, _, text) =>
        side === source ? text.replace(original, changed) : text)).rejects.toThrow(path)
    })
  }

  const content = "ScrollAreaPrimitive.Content"
  type Rejection = { name: string, message: RegExp, edit: SourceEdit }
  const rejects: readonly Rejection[] = [
    ...["accept", "edit"].map((action): Rejection => ({
      name: `a different ${action} shortcut default`,
      message: new RegExp(`keys[.]${action} default matches the prototype batch shortcut`),
      edit: (source, path, text) => source === "app" && path === "config.json"
        ? text.replace(new RegExp(`"${action}"\\s*:\\s*"[a-z]"`), `"${action}": "p"`) : text,
    })),
    {
      name: "a palette default that differs from the prototype",
      message: /keys\.palette default matches the prototype search shortcut/,
      edit: (source, path, text) => source === "app" && path === "config.json"
        ? text.replace(/"palette"\s*:\s*"k"/, '"palette": "p"') : text,
    },
    {
      name: "a different shortcut binding in the search button",
      message: /src\/App\.tsx AppShell/,
      edit: (source, path, text) => source === "app" && path === "src/App.tsx"
        ? text.replace("config.keys.palette", "config.keys.edit") : text,
    },
    {
      name: "a different translation key in the search button",
      message: /src\/App\.tsx AppShell/,
      edit: (source, path, text) => source === "app" && path === "src/App.tsx"
        ? text.replace("navigation.search", "navigation.sessions") : text,
    },
    {
      name: "a different count in the translated session label",
      message: /src\/components\/app-sidebar\.tsx AppSidebar/,
      edit: (source, path, text) => source === "app" && path === "src/components/app-sidebar.tsx"
        ? text.replace("count={state.sessions.length}", "count={1}") : text,
    },
    {
      name: "a different translation key in the sidebar footer",
      message: /src\/components\/app-sidebar\.tsx AppSidebarFooter/,
      edit: (source, path, text) => source === "app" && path === "src/components/app-sidebar.tsx"
        ? text.replace("navigation.keys.title", "navigation.search") : text,
    },
    ...["import type { ScrollArea", "import { type ScrollArea"].map((replacement): Rejection => ({
      name: `a type-only primitive via ${replacement}`,
      message: /imports ScrollArea as ScrollAreaPrimitive/,
      edit: (source, path, text) => source === "app" && path === "src/App.tsx"
        ? text.replace("import { ScrollArea as ScrollAreaPrimitive", replacement + " as ScrollAreaPrimitive")
        : text,
    })),
    {
      name: "a wrong wrapper element",
      message: /src\/App\.tsx AppShell/,
      edit: (source, path, text) => source === "app" && path === "src/App.tsx" ? text.replaceAll(content, "ScrollAreaPrimitive.Viewport") : text,
    },
    {
      name: "a wrong wrapper style",
      message: /src\/App\.tsx AppShell/,
      edit: (source, path, text) => source === "app" && path === "src/App.tsx" ? text.replace('minWidth: "auto"', "minWidth: 0") : text,
    },
    {
      name: "a prototype with two inner divs in the ScrollArea",
      message: /expected exactly one match, found 2/,
      edit: (source, path, text) => source === "prototype" && path === "src/App.tsx" ? text.replace("</ScrollArea>", "<div />\n</ScrollArea>") : text,
    },
  ]
  for (const { name, message, edit } of rejects) {
    test(`rejects ${name}`, async () => {
      await expect(compareShell(edit)).rejects.toThrow(message)
    })
  }
})
