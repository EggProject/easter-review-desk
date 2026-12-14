import { themeTokenNames, type CollapsedSidebar, type PreviewText, type ScrollGeometry, type SelectedRow, type ThemeTokens, type ViewportOverflow } from "./measure.ts"

export interface PrototypeGolden {
  recordedWith: string
  viewport: { width: number; height: number; deviceScaleFactor: number }
  light: {
    firstRow: SelectedRow
    groupLabels: string[]
    selectedAfterJ: SelectedRow
    preview: PreviewText
    tokens: ThemeTokens
  }
  dark: {
    firstRow: SelectedRow
    preview: PreviewText
    tokens: ThemeTokens
  }
  system: { darkTokens: ThemeTokens; lightTokens: ThemeTokens }
  sidebar: {
    light: CollapsedSidebar
    dark: CollapsedSidebar
    tooltips: string[]
    expandedFocusTooltipCount: number
  }
  scroll: { list: ViewportOverflow; preview: ViewportOverflow; geometry: ScrollGeometry }
}

export const goldenFile = new URL("../../goldens/app-shell/prototype.json", import.meta.url)

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null
}

function lookup(value: Record<string, unknown>, name: string): unknown {
  return Object.entries(value).find(([key]) => key === name)?.[1]
}

function isString(value: unknown): value is string {
  return typeof value === "string"
}

function isNumber(value: unknown): value is number {
  return typeof value === "number"
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(isString)
}

function isThemeTokens(value: unknown): value is ThemeTokens {
  if (!isRecord(value)) return false
  for (const name of themeTokenNames) {
    if (!isString(lookup(value, name))) return false
  }
  return true
}

function isSelectedRow(value: unknown): value is SelectedRow {
  return (
    isRecord(value) &&
    isString(lookup(value, "id")) &&
    isString(lookup(value, "title")) &&
    isString(lookup(value, "question"))
  )
}

function isPreviewText(value: unknown): value is PreviewText {
  return (
    isRecord(value) &&
    isString(lookup(value, "title")) &&
    isString(lookup(value, "question")) &&
    isString(lookup(value, "latestComment")) &&
    Array.isArray(value.images) && value.images.every((image: unknown) =>
      isRecord(image) && isNumber(image.width) && isNumber(image.height) && isString(image.hash))
  )
}

function isCollapsedSidebar(value: unknown): value is CollapsedSidebar {
  return (
    isRecord(value) &&
    isNumber(lookup(value, "gapWidth")) &&
    isNumber(lookup(value, "containerWidth")) &&
    isNumber(lookup(value, "containerClientWidth")) &&
    isString(lookup(value, "containerStyleWidth"))
  )
}

function isViewportOverflow(value: unknown): value is ViewportOverflow {
  return (
    isRecord(value) &&
    isString(lookup(value, "selector")) &&
    isNumber(lookup(value, "scrollHeight")) &&
    isNumber(lookup(value, "clientHeight")) &&
    isNumber(lookup(value, "scrollTop"))
  )
}

function isScrollGeometry(value: unknown): value is ScrollGeometry {
  return isRecord(value) && [value.viewport, value.scrollbar, value.thumb].every(
    (part) => Array.isArray(part) && part.length === 4 && part.every(isNumber)
  ) && [value.scrollHeight, value.clientHeight, value.scrollTop].every(isNumber)
}

export function isPrototypeGolden(value: unknown): value is PrototypeGolden {
  if (!isRecord(value)) return false
  if (!isString(lookup(value, "recordedWith"))) return false
  const viewport = lookup(value, "viewport")
  if (
    !isRecord(viewport) ||
    !isNumber(lookup(viewport, "width")) ||
    !isNumber(lookup(viewport, "height")) ||
    !isNumber(lookup(viewport, "deviceScaleFactor"))
  ) {
    return false
  }
  const light = lookup(value, "light")
  if (
    !isRecord(light) ||
    !isSelectedRow(lookup(light, "firstRow")) ||
    !isStringArray(lookup(light, "groupLabels")) ||
    !isSelectedRow(lookup(light, "selectedAfterJ")) ||
    !isPreviewText(lookup(light, "preview")) ||
    !isThemeTokens(lookup(light, "tokens"))
  ) {
    return false
  }
  const dark = lookup(value, "dark")
  if (
    !isRecord(dark) ||
    !isSelectedRow(lookup(dark, "firstRow")) ||
    !isPreviewText(lookup(dark, "preview")) ||
    !isThemeTokens(lookup(dark, "tokens"))
  ) {
    return false
  }
  const system = lookup(value, "system")
  if (
    !isRecord(system) ||
    !isThemeTokens(lookup(system, "darkTokens")) ||
    !isThemeTokens(lookup(system, "lightTokens"))
  ) {
    return false
  }
  const sidebar = lookup(value, "sidebar")
  if (
    !isRecord(sidebar) ||
    !isCollapsedSidebar(lookup(sidebar, "light")) ||
    !isCollapsedSidebar(lookup(sidebar, "dark")) ||
    !isStringArray(lookup(sidebar, "tooltips")) ||
    !isNumber(lookup(sidebar, "expandedFocusTooltipCount"))
  ) {
    return false
  }
  const scroll = lookup(value, "scroll")
  return (
    isRecord(scroll) &&
    isViewportOverflow(lookup(scroll, "list")) &&
    isViewportOverflow(lookup(scroll, "preview")) &&
    isScrollGeometry(lookup(scroll, "geometry"))
  )
}
