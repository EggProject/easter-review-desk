import { expect, it } from "@effect/vitest"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { useBatchFrames, type BatchEditorDraft } from "../src/components/review/batch/use-batch-frames.ts"
import type { BatchReview } from "../src/lib/batch-view.ts"

function frame(id: string, width: number) {
  return {
    id,
    page: id,
    shot: { id, width, measuredWidth: width, height: 480, capturedAt: "", src: "", commit: "" },
  }
}

const review: BatchReview = {
  id: "batch", kind: "batch", title: "", question: "", issueKey: "", sessionId: "",
  page: "", tags: [], status: "waiting-user", createdAt: "", rounds: [], options: [],
  markers: [], comments: [],
  frames: [{ ...frame("decided", 360), verdict: "ok" }, frame("first", 720), frame("next", 360)],
}

function Selection({ initialWidth, draft }: { initialWidth: number | "all"; draft: BatchEditorDraft }) {
  const batch = useBatchFrames(review, draft, initialWidth)
  return [batch.width, batch.selected?.id, batch.free, batch.list.map(({ id }) => id).join(",")].join("/")
}

it.each([
  { initialWidth: 360, draft: null, expected: "360/next/true/next" },
  { initialWidth: 720, draft: null, expected: "720/first/true/first" },
  { initialWidth: 980, draft: null, expected: "all/first/true/first,next" },
  { initialWidth: "all" as const, draft: { frameId: "decided" }, expected: "all/decided/false/decided,first,next" },
])("selects $expected from the configured width and editor draft", ({ initialWidth, draft, expected }) => {
  expect(renderToStaticMarkup(createElement(Selection, { initialWidth, draft }))).toBe(expected)
})
