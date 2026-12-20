import { parity, scale } from "../config.ts"
import type { Locator, Page } from "@playwright/test"
import { pixels, type Raster } from "./compare.ts"

export async function openPrototype(page: Page) {
  await page.goto(new URL("../../../../../docs/artifact/site/proto/index.html", import.meta.url).href)
}

export async function labels(badges: Locator) {
  return badges.evaluateAll((elements) => elements.map((badge) => {
    const { fontFamily, fontSize, fontWeight, lineHeight } = getComputedStyle(badge)
    const { x, y, width, height } = badge.getBoundingClientRect()
    if (!(badge instanceof HTMLElement) || !badge.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) {
      throw new Error("Hidden session label")
    }
    const text = badge.innerText
    if (!text) throw new Error("Missing session label")
    const range = document.createRange()
    range.selectNodeContents(badge)
    const origin = range.getBoundingClientRect()
    const span = document.createElement("span")
    const marker = document.createElement("span")
    marker.style.display = "inline-block"
    span.append(text, marker)
    const children = [...badge.childNodes]
    badge.replaceChildren(span)
    const baseline = marker.getBoundingClientRect().top
    badge.replaceChildren(...children)
    return { text, fontFamily, fontSize, fontWeight, lineHeight, left: origin.left, baseline, box: { x, y, width, height } }
  }))
}

export async function glyphBounds(
  page: Page,
  badges: Locator,
  ids: readonly string[],
  original: Raster,
  names: Awaited<ReturnType<typeof labels>>,
) {
  if (names.length !== ids.length) throw new Error("Missing session badge")
  await badges.evaluateAll((elements, ids) => {
    elements.forEach((element, index) => {
      if (!(element instanceof HTMLElement)) throw new Error("Expected session badge")
      element.style.width = String(element.getBoundingClientRect().width) + "px"
      element.style.justifyContent = "flex-start"
      element.textContent = ids[index] ?? ""
    })
  }, ids)
  for (const [index, label] of (await labels(badges)).entries()) {
    const name = names[index]
    if (label.left !== name?.left || label.baseline !== name.baseline || label.text !== ids[index]) {
      throw new Error(`Session ID probe moved or changed at index ${String(index)}`)
    }
  }
  const alternate = pixels(await page.screenshot({ animations: parity.screenshot.animations }))
  await badges.evaluateAll((elements) => {
    for (const element of elements) element.textContent = ""
  })
  const blank = pixels(await page.screenshot({ animations: parity.screenshot.animations }))
  const { width, height } = original
  return names.flatMap(({ box }) => {
    let x = width
    let y = height
    let right = -1
    let bottom = -1
    for (let row = Math.max(0, Math.floor(box.y * scale)); row < Math.min(height, (box.y + box.height) * scale); row++) {
      for (let col = Math.max(0, Math.floor(box.x * scale)); col < Math.min(width, (box.x + box.width) * scale); col++) {
        const i = row * width + col
        if (original.data[i] === blank.data[i] && alternate.data[i] === blank.data[i]) continue
        x = Math.min(x, col)
        y = Math.min(y, row)
        right = Math.max(right, col)
        bottom = Math.max(bottom, row)
      }
    }
    return right < 0 ? [] : [{ x, y, width: right - x + 1, height: bottom - y + 1 }]
  })
}

export async function reflowQueue(
  page: Page, badgeSelector: string, ids: readonly string[], issues: readonly { key: string; title: string }[],
) {
  await page.evaluate(({ badgeSelector, ids, issues }) => {
    const badges = document.querySelectorAll(badgeSelector)
    if (badges.length !== ids.length) throw new Error("Missing session badge")
    badges.forEach((element, index) => {
      element.textContent = ids[index] ?? ""
    })
    for (const heading of document.querySelectorAll('section[aria-label="Várakozók"] section > h2')) {
      const label = heading.firstChild
      const issue = issues.find(({ key, title }) => label?.textContent === key + " " + title)
      if (issue && label) label.textContent = issue.key
    }
    for (const span of document.querySelectorAll('[data-sidebar="menu-button"] > span')) {
      const issue = issues.find(({ key, title }) => span.textContent === key + " " + title)
      if (issue) span.textContent = issue.key
    }
  }, { badgeSelector, ids, issues })
  // Revisit the top after the checking prototype's text replacement.
  const viewport = page.locator('section[aria-label="Várakozók"] [data-slot="scroll-area-viewport"]')
  await viewport.evaluate((view) => { view.scrollTop = view.scrollHeight })
  await viewport.evaluate((view) => new Promise<void>((resolve) => {
    requestAnimationFrame(() => {
      view.scrollTop = 0
      requestAnimationFrame(() => { resolve() })
    })
  }))
}

export async function replaceArtwork(images: Locator, sources: readonly string[]) {
  await images.evaluateAll((nodes, sources) => {
    if (nodes.length !== sources.length) throw new Error("Missing queue artwork")
    nodes.forEach((node, index) => {
      const source = sources[index]
      if (!(node instanceof HTMLImageElement) || !source) throw new Error("Missing image source")
      node.src = source
    })
  }, sources)
}
