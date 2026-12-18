import type { Page } from "@playwright/test"

export interface ScrollArea {
  readonly left: number
  readonly clientHeight: number
  readonly scrollHeight: number
  readonly content: number
  readonly overflow: boolean
  readonly track: number | null
  readonly inset: number
  readonly thumb: number | null
}

export type StaleReason = "overflow" | "thumb" | "height"

// Every scroll viewport with its vertical track and the thumb it shows. The thumb's translate3d transform returns its box
// in single precision, so its height is read back onto the 1/64 pixel LayoutUnit grid that Chromium stores.
export const scrollAreas = (page: Page): Promise<ScrollArea[]> => page.evaluate(() => [...document.querySelectorAll('[data-slot="scroll-area-viewport"]')].map((viewport) => {
  const scrollbar = viewport.parentElement?.querySelector(':scope > [data-slot="scroll-area-scrollbar"][data-orientation="vertical"]')
  const thumb = scrollbar?.querySelector('[data-slot="scroll-area-thumb"]')
  const track = scrollbar instanceof HTMLElement ? getComputedStyle(scrollbar) : null
  const margin = thumb instanceof HTMLElement ? getComputedStyle(thumb) : null
  const inset = (track ? Number.parseFloat(track.paddingTop) + Number.parseFloat(track.paddingBottom) : 0)
    + (margin ? Number.parseFloat(margin.marginTop) + Number.parseFloat(margin.marginBottom) : 0)
  return {
    left: viewport.getBoundingClientRect().left, clientHeight: viewport.clientHeight, scrollHeight: viewport.scrollHeight,
    content: viewport.firstElementChild?.getBoundingClientRect().height ?? 0,
    overflow: viewport.hasAttribute("data-has-overflow-y"),
    track: scrollbar instanceof HTMLElement ? scrollbar.offsetHeight : null, inset,
    thumb: thumb instanceof HTMLElement ? Math.round(thumb.getBoundingClientRect().height * 64) / 64 : null,
  }
}))

// The thumb height Base UI 1.9.0 computeThumbPosition gives for the current sizes, truncated to the 1/64 pixel grid.
export function thumbHeight({ clientHeight, scrollHeight, track, inset }: ScrollArea) {
  const usable = Math.min(track ?? 0, clientHeight - inset)
  return Math.trunc(Math.max(16, usable * clientHeight / scrollHeight) * 64) / 64
}

// A viewport still shows an earlier layout when its overflow indication disagrees with its sizes, when it overflows
// without a thumb, or when its thumb does not have the height of the current sizes.
export function staleThumbs(areas: readonly ScrollArea[]) {
  return areas.flatMap((area, index): { index: number; left: number; reason: StaleReason; thumb: number | null; expected: number | null }[] => {
    const expected = area.overflow ? thumbHeight(area) : null
    const reason: StaleReason | null = area.overflow !== area.scrollHeight > area.clientHeight ? "overflow"
      : area.overflow && area.thumb === null ? "thumb"
      : area.overflow && area.thumb !== expected ? "height" : null
    return reason ? [{ index, left: area.left, reason, thumb: area.thumb, expected }] : []
  })
}

// The box and the computed corner radius of every vertical thumb, the input of the raster comparison of the thumbs.
export const thumbBoxes = (page: Page) => page.locator('[data-slot="scroll-area-scrollbar"][data-orientation="vertical"] [data-slot="scroll-area-thumb"]')
  .evaluateAll((nodes) => nodes.map((node) => {
    const { left, top, width, height } = node.getBoundingClientRect()
    return { left, top, width, height, borderRadius: getComputedStyle(node).borderRadius }
  }))
