import { expect, type CDPSession } from "@playwright/test"
import { withRelease } from "../../../src/browser/rendered.ts"
import type { Tone } from "./marks.ts"

async function computed(session: CDPSession, nodeId: number) {
  const { computedStyle } = await session.send("CSS.getComputedStyleForNode", { nodeId })
  return new Map(computedStyle.map(({ name, value }) => [name, value]))
}

export async function markLayer(session: CDPSession) {
  const { root } = await session.send("DOM.getDocument", { depth: -1, pierce: true })
  const html = root.children?.find(node => node.localName === "html")
  const layer = html?.children?.find(node => node.localName === "desk-marks-layer")
  const shadow = layer?.shadowRoots?.find(node => node.shadowRootType === "closed")
  if (!shadow) throw new Error("Missing closed mark layer")
  return shadow
}

// The React selection and the isolated content script redraw are separate events.
// Observe the closed root through CDP, including a redraw that preceded the subscription.
export async function waitForRedraw(session: CDPSession, nodeId: number, previous = "") {
  const { object } = await session.send("DOM.resolveNode", { nodeId })
  const objectId = object.objectId
  if (!objectId) throw new Error("Missing mark layer object")
  await withRelease(async () => {
    const reply = await session.send("Runtime.callFunctionOn", {
      objectId,
      arguments: [{ value: previous }],
      functionDeclaration: `function(previous) {
        return new Promise(resolve => {
          const changed = () => {
            const box = this.firstElementChild
            if (box && getComputedStyle(box).borderTopColor !== previous) {
              observer.disconnect()
              resolve(true)
            }
          }
          const observer = new MutationObserver(changed)
          observer.observe(this, { childList: true })
          changed()
        })
      }`,
      awaitPromise: true,
      returnByValue: true,
    })
    expect(reply.result.value).toBe(true)
  }, () => session.send("Runtime.releaseObject", { objectId }))
}

export async function checkLayer(
  session: CDPSession,
  layer: Awaited<ReturnType<typeof markLayer>>,
  expected: readonly Tone[],
  hover?: Tone,
) {
  const numbers: string[] = []
  for (const box of layer.children ?? []) {
    expect(box.localName).toBe("div")
    const border = await computed(session, box.nodeId)
    const badge = box.children?.[0]
    const number = badge?.children?.[0]?.nodeValue
    const tone = number ? expected[Number(number) - 1] : hover
    if (!tone) throw new Error("Unexpected mark " + String(number))
    for (const side of ["top", "right", "bottom", "left"]) {
      expect(border.get(`border-${side}-color`)).toBe(tone.value)
      expect(parseFloat(border.get(`border-${side}-width`) ?? "")).toBeGreaterThan(0)
    }
    // A dashed hover rectangle has no numbered badge.
    if (border.get("border-top-style") === "dashed") continue
    expect(box.children).toHaveLength(1)
    if (badge?.localName !== "span" || !number) throw new Error("Missing live mark badge")
    const text = await computed(session, badge.nodeId)
    expect(text.get("background-color")).toBe(tone.value)
    expect(text.get("color")).toBe(tone.foreground)
    numbers.push(number)
  }
  expect(numbers).toEqual(expected.map((_, index) => String(index + 1)))
}
