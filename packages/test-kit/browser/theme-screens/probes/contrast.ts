import { expect, type Page } from "@playwright/test"

// Keep the live controls and their CSS, including ancestor selectors and dark islands.
// Keyboard navigation must not select an inbox row or dismiss a menu during this probe.
export function contrastProbe() {
  const minimum = 3
  const violations: { control: string; property: string; value: string; background: string; ratio: number }[] = []
  const brokenVideoRings: string[] = []
  const context = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true })
  if (!context) throw new Error("Missing sRGB canvas")

  function luminance(red: number, green: number, blue: number) {
    const linear = (channel: number) => {
      const value = channel / 255
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
    }
    return 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue)
  }

  function contrast(first: number, second: number) {
    return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05)
  }

  // Paint from the foreground towards the root. Group opacity applies to the whole
  // subtree before it is composited onto the next ancestor's surface.
  const pixel = (element: Element, color: string, border: boolean) => {
    context.clearRect(0, 0, 1, 1)
    context.globalCompositeOperation = "destination-over"
    context.fillStyle = color
    context.fillRect(0, 0, 1, 1)
    for (let layer: Element | null = element; layer; layer = layer.parentElement) {
      const style = getComputedStyle(layer)
      if (layer !== element || (border && style.backgroundClip === "border-box")) {
        context.fillStyle = style.backgroundColor
        context.fillRect(0, 0, 1, 1)
      }
      if (style.opacity !== "1") {
        context.globalCompositeOperation = "destination-in"
        context.globalAlpha = Number(style.opacity)
        context.fillStyle = "currentColor"
        context.fillRect(0, 0, 1, 1)
        context.globalAlpha = 1
        context.globalCompositeOperation = "destination-over"
      }
    }
    const [red, green, blue, alpha] = context.getImageData(0, 0, 1, 1).data
    if (red === undefined || green === undefined || blue === undefined || alpha !== 255) {
      throw new Error("Missing opaque theme background for " + element.localName)
    }
    return { color: [red, green, blue].join(","), luminance: luminance(red, green, blue) }
  }

  function measure(element: HTMLElement, property: string, value: string) {
    const behind = pixel(element, "transparent", false)
    const painted = pixel(element, value, property.startsWith("border"))
    const ratio = contrast(behind.luminance, painted.luminance)
    if (ratio < minimum) {
      const label = element.getAttribute("aria-label") ?? element.id
      const control = [element.localName, element.dataset.slot, label || element.textContent.trim()].join(" ")
      violations.push({ control, property, value, background: behind.color, ratio })
    }
  }

  const targets = [...document.querySelectorAll<HTMLElement>(
    'button, input, textarea, select, a[href], [role="button"], [role="radio"], [role="checkbox"], [role="switch"], [role="slider"], [role="tab"], [role="combobox"], [role="option"], [role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"], [role="separator"][tabindex], [role="link"], [data-slot="media-player"], dl[tabindex], [contenteditable="true"]',
  )].filter(element => !element.closest('[inert], [aria-disabled="true"], :disabled, [data-disabled]') &&
    element.checkVisibility({ opacityProperty: true, visibilityProperty: true }))

  function surfaces(element: HTMLElement) {
    const group = element.closest<HTMLElement>(
      '[data-slot="input-group"], [data-slot="field-label"]:has(>[data-slot="field"]), [data-slot="slider-thumb"]',
    )
    return group && group !== element ? [element, group] : [element]
  }

  function finishTransitions() {
    for (const transition of document.getAnimations()) {
      if (transition instanceof CSSTransition) transition.finish()
    }
  }

  function describe(element: Element | undefined | null) {
    return element ? [element.localName, element.getAttribute("data-slot"), element.id].join(" ") : "none"
  }

  const restingShadows = new Map<HTMLElement, string>()
  function ring(element: HTMLElement) {
    const focused = getComputedStyle(element).boxShadow
    if (focused === restingShadows.get(element)) return undefined
    const shadows = focused.split(/, (?![^()]*\))/)
    let color: string | undefined
    let spread = 0
    for (const shadow of shadows) {
      const match = /^(.+) 0px 0px 0px ([\d.]+)px$/.exec(shadow)
      if (!match?.[1] || !Number(match[2])) continue
      color ??= match[1]
      spread = Math.max(spread, Number(match[2]))
    }
    return color ? { color, spread } : undefined
  }

  async function image(png: string) {
    const bitmap = await createImageBitmap(new Blob([Uint8Array.fromBase64(png)], { type: "image/png" }))
    try {
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
      const brush = canvas.getContext("2d")
      if (!brush) throw new Error("Missing video focus canvas")
      brush.drawImage(bitmap, 0, 0)
      return brush.getImageData(0, 0, bitmap.width, bitmap.height)
    } finally {
      bitmap.close()
    }
  }

  function brightness(frame: ImageData, index: number) {
    const offset = index * 4
    const red = frame.data[offset], green = frame.data[offset + 1], blue = frame.data[offset + 2]
    if (red === undefined || green === undefined || blue === undefined) throw new Error("Pixel outside focus capture")
    return luminance(red, green, blue)
  }

  const original = document.activeElement
  const focusVisible = original?.matches(":focus-visible") ?? false
  const pageSelection = document.getSelection()
  const { anchorNode, anchorOffset, focusNode, focusOffset } = pageSelection ?? {}
  const selection = original instanceof HTMLInputElement || original instanceof HTMLTextAreaElement
    ? { start: original.selectionStart, end: original.selectionEnd, direction: original.selectionDirection } : null
  const scroll = [...document.querySelectorAll("*")]
    .filter(element => element.scrollHeight > element.clientHeight || element.scrollWidth > element.clientWidth)
    .map(element => ({ element, top: element.scrollTop, left: element.scrollLeft }))
  const anchor = document.createElement("span")
  anchor.tabIndex = -1
  anchor.style.position = "fixed"
  const events = new AbortController()
  for (const name of ["focus", "blur", "focusin", "focusout", "keydown", "keyup", "selectionchange"]) {
    window.addEventListener(name, event => { event.stopPropagation() }, { capture: true, signal: events.signal })
  }
  const tabStops = targets.filter(element => element.tabIndex >= 0 || element.isContentEditable)
  let index = 0
  return {
    start() {
      if (original instanceof HTMLElement) original.blur()
      finishTransitions()
      for (const element of new Set(targets.flatMap(surfaces))) {
        const style = getComputedStyle(element)
        restingShadows.set(element, style.boxShadow)
        for (const side of ["top", "right", "bottom", "left"]) {
          const property = "border-" + side
          if (!parseFloat(style.getPropertyValue(property + "-width"))) continue
          const color = style.getPropertyValue(property + "-color")
          if (color !== "rgba(0, 0, 0, 0)") measure(element, property, color)
        }
      }
    },
    next() {
      const element = tabStops[index++]
      if (!element) return false
      // Give Tab a local starting point even when the previous item is an iframe.
      element.before(anchor)
      anchor.focus({ preventScroll: true })
      if (document.activeElement !== anchor) throw new Error("Cannot start Tab before " + describe(element))
      return true
    },
    read() {
      anchor.remove()
      const element = tabStops[index - 1]
      if (!element || !element.matches(":focus-visible")) {
        throw new Error("Tab missed " + describe(element) + " and reached " + describe(document.activeElement))
      }
      finishTransitions()
      for (const surface of surfaces(element)) {
        const shadow = ring(surface)
        if (shadow) {
          // The video frame and gradient are siblings, outside the ancestor colour stack.
          if (surface.closest('[data-slot="media-player-controls"]')) {
            const margin = Math.ceil(shadow.spread) + 1
            const box = surface.getBoundingClientRect()
            return {
              x: Math.floor(box.left) - margin, y: Math.floor(box.top) - margin,
              width: Math.ceil(box.right) - Math.floor(box.left) + 2 * margin,
              height: Math.ceil(box.bottom) - Math.floor(box.top) + 2 * margin,
            }
          }
          measure(surface, "box-shadow", shadow.color)
          return
        }
      }
      measure(element, "box-shadow", "transparent")
    },
    async checkVideoRing(focused: string, background: string) {
      const [painted, behind] = await Promise.all([image(focused), image(background)])
      const { width, height } = painted
      if (width !== behind.width || height !== behind.height) throw new Error("Video focus capture size changed")
      // A continuous high-contrast band must enclose the control. Flood from its centre
      // through pixels below 3:1. Reaching the outside exposes a gap in both bands.
      const inside = new Set([Math.floor(height / 2) * width + Math.floor(width / 2)])
      for (const point of inside) {
        const column = point % width
        if (!column || column === width - 1 || point < width || point >= width * (height - 1)) {
          const element = document.activeElement
          brokenVideoRings.push(element?.getAttribute("aria-label") ?? describe(element))
          return
        }
        for (const next of [point - 1, point + 1, point - width, point + width]) {
          if (inside.has(next)) continue
          if (contrast(brightness(painted, next), brightness(behind, next)) < minimum) inside.add(next)
        }
      }
    },
    restore() {
      try {
        anchor.remove()
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
        if (original === document.body && document.body.tabIndex < 0) {
          document.body.prepend(anchor)
          anchor.focus({ preventScroll: true })
          anchor.remove()
        }
        if (original instanceof HTMLElement) original.focus({ preventScroll: true, focusVisible })
        if ((original instanceof HTMLInputElement || original instanceof HTMLTextAreaElement) &&
            selection && selection.start !== null && selection.end !== null) {
          original.setSelectionRange(selection.start, selection.end, selection.direction ?? "none")
        } else if (anchorNode && focusNode && anchorOffset !== undefined && focusOffset !== undefined) {
          pageSelection?.setBaseAndExtent(anchorNode, anchorOffset, focusNode, focusOffset)
        } else {
          pageSelection?.removeAllRanges()
        }
        finishTransitions()
        for (const { element, top, left } of scroll) element.scrollTo({ top, left, behavior: "instant" })
        if (document.activeElement !== original) throw new Error("Could not restore the original focus")
        if (brokenVideoRings.length) throw new Error("Video focus contrast below 3:1 on " + brokenVideoRings.join(", "))
        return violations
      } finally {
        events.abort()
      }
    },
  }
}

export async function checkContrast(page: Page) {
  const probe = await page.evaluateHandle(contrastProbe)
  let violations
  try {
    await probe.evaluate(session => { session.start() })
    while (await probe.evaluate(session => session.next())) {
      await page.keyboard.press("Tab")
      const clip = await probe.evaluate(session => session.read())
      if (clip) {
        const focused = await page.screenshot({ clip, animations: "disabled" })
        const background = await page.screenshot({
          clip, animations: "disabled",
          style: '[data-slot="media-player-controls"] :focus-visible { box-shadow: none !important; transition: none !important }',
        })
        await probe.evaluate((session, [ring, base]) => session.checkVideoRing(ring, base),
          [focused.toString("base64"), background.toString("base64")] as const)
      }
    }
  } finally {
    try {
      violations = await probe.evaluate(session => session.restore())
    } finally {
      await probe.dispose()
    }
  }
  expect(violations).toEqual([])
}
