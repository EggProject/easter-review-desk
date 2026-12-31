import { expect, it } from "@effect/vitest"
import { submissionRequest } from "@easter-review-desk/tab-drafts/request"
import type { LiveMark } from "@easter-review-desk/page-capture/messages"

const png = "data:image/png;base64,iVBORw0KGgo="
const mark: LiveMark = {
  id: "mark-1",
  kind: "element",
  selector: "#cart-count",
  fractions: { x: 0, y: 0, w: 1, h: 1 },
  text: "128",
  x: 0,
  y: 0.1,
  w: 0.25,
  h: 0.5,
}

it("sends the page address, title, pictures, positions and notes with both optional targets", () => {
  const result = submissionRequest({
    pageUrl: "https://zoldsegbolt.example/kosar",
    pageTitle: "Kosár | Zöldség Bolt",
    marks: [
      { mark, dataUrl: png, width: 2160, height: 1800, color: "green", note: "a számláló lelóg a fejlécről" },
      { mark: { ...mark, id: "mark-2", kind: "area", x: 1 }, dataUrl: png, width: 2160, height: 1800, color: "blue", note: "" },
    ],
    sessionId: "s-coord",
    issueKey: "SHOP-101",
  })
  expect(result).toStrictEqual({
    pageUrl: "https://zoldsegbolt.example/kosar",
    pageTitle: "Kosár | Zöldség Bolt",
    marks: [
      {
        picture: { src: png, width: 2160, height: 1800, x: 0, y: 0.1, w: 0.25, h: 0.5 },
        color: "green",
        note: "a számláló lelóg a fejlécről",
      },
      {
        picture: { src: png, width: 2160, height: 1800, x: 1, y: 0.1, w: 0.25, h: 0.5 },
        color: "blue",
        note: "",
      },
    ],
    sessionId: "s-coord",
    issueKey: "SHOP-101",
  })
})

it("omits absent and empty targets so the submit stays unassigned", () => {
  const draft = {
    pageUrl: "http://127.0.0.1:4100/index.html",
    pageTitle: "Kosár | Zöldség Bolt",
    marks: [{ mark, dataUrl: png, width: 1, height: 1, color: "blue" as const, note: "a számláló lelóg a fejlécről" }],
  }
  expect(submissionRequest(draft)).not.toHaveProperty("sessionId")
  expect(submissionRequest(draft)).not.toHaveProperty("issueKey")
  expect(submissionRequest({ ...draft, sessionId: "", issueKey: "" })).not.toHaveProperty("sessionId")
  expect(submissionRequest({ ...draft, sessionId: "", issueKey: "" })).not.toHaveProperty("issueKey")
  expect(submissionRequest({ ...draft, marks: [] }).marks).toStrictEqual([])
})
