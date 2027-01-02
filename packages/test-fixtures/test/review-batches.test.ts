import { createTranslations } from "@easter-review-desk/i18n/runtime"
import { FrameGridLabels } from "@easter-review-desk/ui-batch-parts/batch-parts"
import { DecidedFramesLabels } from "@easter-review-desk/ui-decided-frames/decided-frames"
import { batchLabels, batchScreenText } from "../src/browser/review-batches-labels.ts"
import { expect, it } from "@effect/vitest"
import { Batch } from "@easter-review-desk/domain-schemas/review"
import { batchProgress, markersOfFrame, selectedFrame, visibleFrames } from "@easter-review-desk/review-state/lib/batch-view"
import { Schema } from "effect"
import { batchComparison } from "../src/browser/review-batches-samples.ts"

it("opens an undecided frame at either width and keeps comments and marks attached to their frame", () => {
  const review = Schema.decodeUnknownSync(Batch)(batchComparison)
  expect(batchProgress(review)).toEqual({ total: 4, ok: 1, change: 1, open: 2 })
  expect(selectedFrame(visibleFrames(review, 640))?.id).toBe("checkout")
  expect(selectedFrame(visibleFrames(review, 960))?.id).toBe("confirmation")
  expect(review.frames.find(frame => frame.verdict === "change")?.note).toBe("Tighten spacing")
  expect(markersOfFrame(review, "checkout")).toEqual([])
  expect(markersOfFrame(review, "address").map(marker => marker.id)).toEqual(["address-note"])
})

it.each(["hu", "en"] as const)("formats the batch controls for editing and returning in %s", async language => {
  const translate = (await createTranslations(language)).getFixedT(language, "web")
  const labels = batchLabels(translate)
  const screen = batchScreenText(translate, batchComparison)
  expect(screen.progressLabel).toBe(language === "hu" ? "2 / 4 átnézve, 1 változtatás" : "2 / 4 reviewed, 1 change")
  expect(screen.formatRemaining(2)).toBe(language === "hu" ? "2 kép vár átnézésre" : "2 images awaiting review")
  expect(screen.formatReviewed(2)).toBe(language === "hu" ? "Átnézett képek (2)" : "Reviewed images (2)")
  expect(screen.formatFrameLabel("Checkout", 640)).toContain("640 px")
  expect(Schema.is(FrameGridLabels)(labels.grid)).toBe(true)
  expect(Schema.is(DecidedFramesLabels)(labels.decided)).toBe(true)
  expect(labels.grid.verdict).toEqual(labels.decided.verdict)
  expect(labels.comment.cancel).toBe(labels.question.cancel)
  expect(labels.question.clearComment).not.toBe(screen.formatClearBoth(1))
  expect(screen.formatClearMarks(2)).toBe(language === "hu"
    ? "Törlöd a kép 2 jelölését?" : "Delete 2 marks on this image?")
  expect(labels.toolbar.width).not.toBe(labels.toolbar.all)
})
