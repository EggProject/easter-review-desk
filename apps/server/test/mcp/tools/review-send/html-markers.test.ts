import type { ReviewSendInput } from "@easter-review-desk/mcp-contract/review-send"
import { expect, it } from "@effect/vitest"
import { uploadMarkers } from "@easter-review-desk/hyper-transport/mcp/tools/review-send/markers"

const mark = { n: 1, note: "Check the button.", anchor: { selector: "#pay" } } as const
const area = { x: 0.25, y: 0.5, w: 0.5, h: 0.25 }
const bundle = { flavor: "mockup", widths: [390], folder: ".", entry: "index.html" } as const

it("marks the whole element unless the HTML mark names an area", () => {
  const state = { ...mark, sideId: "a", width: 390 } as const
  const review = {
    kind: "html", title: "Payment", question: "Is the button in place?", upload: "page",
    html: { flavor: "prototype", widths: [390], panes: [{ id: "a", label: "Cart", folder: ".", entry: "index.html" }] },
    markers: [state, { ...state, ...area, n: 2 }],
  } satisfies ReviewSendInput
  expect(uploadMarkers(review)).toMatchObject([{ n: 1, x: 0, y: 0, w: 1, h: 1 }, { n: 2, ...area }])
})

it("marks the whole element of an HTML option unless the mark names an area", () => {
  const option = { ...mark, optionId: "first" }
  const review = {
    kind: "variants", title: "Payment", question: "Which one?", upload: "page",
    options: [{ id: "first", label: "First", description: "Button below.", recommended: true, bundle }],
    markers: [option, { ...option, ...area, n: 2 }],
  } satisfies ReviewSendInput
  expect(uploadMarkers(review)).toMatchObject([{ n: 1, x: 0, y: 0, w: 1, h: 1 }, { n: 2, ...area }])
})
