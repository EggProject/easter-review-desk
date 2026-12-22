import { expect, type Locator } from "@playwright/test"
import { isDeepStrictEqual } from "node:util"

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

export function compareLabels<T extends { text: string; baseline: number }>(
  expected: readonly T[], actual: readonly T[],
) {
  if (actual.length !== expected.length) throw new Error("Wrong session label count")
  return expected.flatMap((label, index) => {
    const result = actual[index]
    return isDeepStrictEqual(label, result) ? [] : [{ index, expected: label, actual: result }]
  })
}

type Label = Awaited<ReturnType<typeof labels>>[number]

export async function checkLabels(badges: Locator, measurements: Readonly<Record<string, readonly Label[]>>, filename: string) {
  const expected = measurements[filename]
  if (!expected) throw new Error("Missing session label measurements for " + filename)
  expect(compareLabels(expected, await labels(badges)), filename).toEqual([])
}

export async function rejectChangedLabel(badge: Locator) {
  const expected = await labels(badge)
  const restore = await badge.evaluateHandle((element) => {
    const children = [...element.childNodes]
    element.textContent = "s-w28"
    return () => { element.replaceChildren(...children) }
  })
  expect(compareLabels(expected, await labels(badge)).map(({ index }) => index)).toEqual([0])
  await restore.evaluate((reset) => { reset() })
  const undo = await badge.evaluateHandle((element) => {
    if (!(element instanceof HTMLElement)) throw new Error("Expected session badge")
    const { position, top } = element.style
    element.style.position = "relative"
    element.style.top = "1px"
    return () => { Object.assign(element.style, { position, top }) }
  })
  expect(compareLabels(expected, await labels(badge)).map(({ index }) => index)).toEqual([0])
  await undo.evaluate((reset) => { reset() })
  expect(await labels(badge)).toEqual(expected)
}
