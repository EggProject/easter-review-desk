import { expect, type Page } from "@playwright/test"

// This function also runs in Chrome's side panel via Runtime.evaluate.
export function inspectColors() {
  const violations: { element: string; property: string; value: string }[] = []
  const canvas = new OffscreenCanvas(1, 1)
  const context = canvas.getContext("2d", { willReadFrequently: true })
  if (!context) throw new Error("Missing sRGB canvas")
  const cache = new Map<string, string>()
  const colorKey = (value: string) => {
    const cached = cache.get(value)
    if (cached !== undefined) return cached
    if (!CSS.supports("color", value)) throw new Error("Unresolved color: " + value)
    // Read opaque sRGB bytes to avoid rounding a translucent pixel twice.
    context.fillStyle = `color(from ${value} srgb r g b / 1)`
    context.fillRect(0, 0, 1, 1)
    const bytes = context.getImageData(0, 0, 1, 1).data
    context.fillStyle = `color(from ${value} srgb r g b)`
    const alpha = context.fillStyle.match(/\/ ([^)]+)\)$/)?.[1] ?? "1"
    const key = alpha === "0" ? "transparent" : bytes.slice(0, 3).join(",") + "/" + alpha
    cache.set(value, key)
    return key
  }

  // Chrome serializes resolved colors as functions even inside compound values.
  const colors = (value: string) => value.replace(/url\("[^"]*"\)/g, "")
    .match(/\b(?:rgba?|hsla?|hwb|(?:ok)?l(?:ab|ch)|color)\([^()]*\)/g) ?? []
  const tokenNames = new Set<string>()
  const modifiers: { selector: string; token: string; amount: string }[] = []
  const preflight = document.createElement("span").style
  preflight.color = "color-mix(in oklab, currentcolor 50%, transparent)"
  let placeholderMix: string | undefined
  const scopes = new Set(["html", "[data-mode]"])
  function readRules(rules: CSSRuleList) {
    for (const rule of rules) {
      if (rule instanceof CSSGroupingRule) readRules(rule.cssRules)
      if (!(rule instanceof CSSStyleRule)) continue
      const selector = rule.selectorText
      // Tailwind Preflight mixes the input's current text colour for its placeholder.
      if (selector === "::placeholder" && rule.style.color === preflight.color) {
        placeholderMix = rule.style.color
      }
      if (selector.includes("[data-theme") && document.querySelector(selector)) {
        if (rule.style.getPropertyValue("--input")) scopes.add(selector)
        // Tailwind nests later declarations under @supports and CSSNestedDeclarations.
        for (const [name] of rule.cssText.matchAll(/--[\w-]+(?=:)/g)) tokenNames.add(name)
      }
      if (!selector.includes("\\/")) continue
      for (const [, token, amount] of rule.cssText.matchAll(/color-mix\(in oklab, var\((--[\w-]+)\) ([\d.]+%), transparent\)/g)) {
        if (token && amount) modifiers.push({ selector, token, amount })
      }
    }
  }
  for (const sheet of document.styleSheets) readRules(sheet.cssRules)
  for (const name of getComputedStyle(document.documentElement)) {
    if (name.startsWith("--mark-")) tokenNames.add(name)
  }

  function palette(scope: Element) {
    const style = getComputedStyle(scope)
    const allowed = new Set(["transparent"])
    const fonts = new Set<string>()
    const frameBackgrounds = new Map<string, string>()
    const modified = new Map<string, string[]>()
    const sample = document.createElement("span")
    sample.hidden = true
    document.head.append(sample)
    try {
      const resolved = getComputedStyle(sample)
      for (const name of tokenNames) {
        const value = style.getPropertyValue(name).trim()
        if (!value) continue
        if (CSS.supports("color", value)) allowed.add(colorKey(value))
        if (name.startsWith("--elevation-") || name.startsWith("--ep-shadow-")) {
          sample.style.boxShadow = value
          for (const color of colors(resolved.boxShadow)) allowed.add(colorKey(color))
        }
        if (name === "--type-sans" || name === "--type-mono") {
          sample.style.fontFamily = value
          fonts.add(resolved.fontFamily)
        }
      }
      // Resolve the shared --frame-canvas system color in the frame's own scheme.
      const frameCanvas = style.getPropertyValue("--frame-canvas")
      if (frameCanvas) {
        sample.style.backgroundColor = frameCanvas
        for (const scheme of ["light", "dark"]) {
          sample.style.colorScheme = scheme
          frameBackgrounds.set(scheme, colorKey(resolved.backgroundColor))
        }
      }
      for (const { selector, token, amount } of modifiers) {
        const value = style.getPropertyValue(token)
        if (!tokenNames.has(token) || !value) continue
        const key = colorKey(`color-mix(in oklab, ${value} ${amount}, transparent)`)
        const selectors = modified.get(key) ?? []
        selectors.push(selector)
        modified.set(key, selectors)
      }
    } finally {
      sample.remove()
    }
    if (!fonts.size || !allowed.has(colorKey(style.getPropertyValue("--foreground")))) {
      throw new Error("Missing active theme tokens")
    }
    return { allowed, fonts, modified, frameBackgrounds }
  }

  const palettes = new Map<Element, ReturnType<typeof palette>>()
  const activeScopes = [...scopes].join(",")
  for (const scope of document.querySelectorAll(activeScopes)) palettes.set(scope, palette(scope))
  for (const element of document.querySelectorAll("*")) {
    if (!element.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue
    const active = palettes.get(element.closest(activeScopes) ?? document.documentElement)
    if (!active) throw new Error("Missing theme scope")
    const label = [element.localName + (element.id ? "#" + element.id : ""), ...element.classList].join(".")
    // Difference blending needs a white strip where only one image exists.
    const strip = element.matches('div[data-testid="image-difference-strip"].bg-white')
    for (const name of element.classList) {
      if (/(?:^|:)(?:bg|from|via|to|text|border|ring|stroke|fill)-(?:white|black)(?:\/|$)/.test(name) &&
          !(strip && name === "bg-white")) violations.push({ element: label, property: "class", value: name })
    }
    for (const pseudo of ["", "::before", "::after", "::placeholder"]) {
      if (pseudo === "::placeholder" && !element.matches(":placeholder-shown")) continue
      const style = getComputedStyle(element, pseudo || null)
      if (pseudo && (style.display === "none" || style.visibility !== "visible" || style.opacity === "0")) continue
      if (pseudo && pseudo !== "::placeholder" && ["none", "normal"].includes(style.content)) continue
      const report = (property: string, value: string) => {
        violations.push({ element: label + pseudo, property, value })
      }
      const hasText = pseudo ? pseudo === "::placeholder" || style.content !== '""'
        : element.matches("input, textarea, select, button") ||
          [...element.childNodes].some(node => node.nodeType === Node.TEXT_NODE && node.textContent?.trim())
      if (hasText && !active.fonts.has(style.fontFamily)) report("font-family", style.fontFamily)

      const check = (property: string, color = style.getPropertyValue(property)) => {
        const key = colorKey(color)
        if (active.allowed.has(key)) return
        if (!pseudo && property === "background-color") {
          if (strip && key === colorKey("white")) return
          if (element.matches("iframe.review-frame") && active.frameBackgrounds.get(style.colorScheme) === key) return
        }
        if (pseudo === "::placeholder" && placeholderMix && ["color", "caret-color", "text-decoration-color"].includes(property)) {
          const base = getComputedStyle(element).color
          if (active.allowed.has(colorKey(base)) && key === colorKey(placeholderMix.replace(/currentcolor/i, base))) return
        }
        const selectors = active.modified.get(key) ?? []
        const inherited = ["color", "caret-color", "text-decoration-color", "fill", "stroke"].includes(property)
        if (selectors.some(selector => inherited ? element.closest(selector) : element.matches(selector))) return
        report(property, color)
      }
      for (const property of ["color", "background-color", "caret-color", "text-decoration-color"]) check(property)
      for (const edge of ["border-top", "border-right", "border-bottom", "border-left", "outline"]) {
        if (parseFloat(style.getPropertyValue(edge + "-width")) > 0 &&
            !["none", "hidden"].includes(style.getPropertyValue(edge + "-style"))) check(edge + "-color")
      }
      for (const property of ["background-image", "box-shadow"]) {
        for (const color of colors(style.getPropertyValue(property))) check(property, color)
      }
      if (element instanceof SVGElement) {
        for (const property of ["fill", "stroke"]) {
          for (const color of colors(style.getPropertyValue(property))) check(property, color)
        }
      }
    }
  }
  return violations
}

export async function checkColors(page: Page) {
  await page.evaluate(async () => {
    const transitions = document.getAnimations().filter(animation => animation instanceof CSSTransition)
    await Promise.allSettled(transitions.map(transition => transition.finished))
  })
  expect(await page.evaluate(inspectColors)).toEqual([])
}
