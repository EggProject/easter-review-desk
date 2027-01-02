import { createTranslations } from "@easter-review-desk/i18n/runtime"
import { ImageToolbarProps } from "@easter-review-desk/ui-image-toolbar/image-toolbar"
import { comparisonLabels, comparisonToolbar, comparisonWarnings } from "../src/browser/review-images-labels.ts"
import { expect, it } from "@effect/vitest"
import { BeforeAfter } from "@easter-review-desk/domain-schemas/review"
import { availableWidths, markersFor, shotAt, startWidth } from "@easter-review-desk/review-state/lib/image-view"
import { Schema } from "effect"
import { imageComparison } from "../src/browser/review-images-samples.ts"

it("starts on the annotated width and keeps marks on their side when comparing two images", () => {
  const review = Schema.decodeUnknownSync(BeforeAfter)(imageComparison)
  const [before, after] = review.sides
  expect(availableWidths(review)).toEqual([640, 960])
  expect(startWidth(review)).toBe(640)
  expect(shotAt(before, 640)?.src).not.toBe(shotAt(after, 640)?.src)
  expect(shotAt(before, 960)).toMatchObject({ width: 960, measuredWidth: 948 })
  expect(shotAt(after, 960)).toBeUndefined()
  expect(markersFor(review, "a", 640)).toEqual([])
  expect(markersFor(review, "b", 640).map(({ note }) => note)).toEqual(["Tighten spacing"])
  expect(markersFor(review, "b", 960)).toEqual([])
})

it.each(["hu", "en"] as const)("formats the image controls and the measured width warning in %s", async language => {
  const translate = (await createTranslations(language)).getFixedT(language, "web")
  const labels = comparisonLabels(translate)
  expect(labels.imageViews.compare).toBe(language === "hu" ? "Before és After összehasonlítása" : "Compare Before and After")
  expect(labels.imageViews.fadeAmount).toBe(language === "hu" ? "Áttűnés mértéke" : "Fade amount")
  expect(labels.form.note).toBe(language === "hu" ? "Mit látsz itt?" : "What do you see here?")
  const toolbar = comparisonToolbar(translate)
  const review = Schema.decodeUnknownSync(BeforeAfter)(imageComparison)
  const [before] = review.sides
  expect(Schema.is(ImageToolbarProps)({
    ...toolbar, width: startWidth(review), size: "fit", view: "side",
    paired: true, draftOpen: false, mobile: false,
    marks: { visible: true, drawing: false, canDraw: true, canToggleVisible: true },
  })).toBe(true)
  expect(toolbar.widths.map(entry => entry.value)).toEqual([640, 960])
  expect(toolbar.views.side.label).not.toBe(toolbar.views.stack.label)
  const wide = shotAt(before, 960)
  if (wide === undefined) throw new Error("Missing wide comparison shot")
  const warning = comparisonWarnings(translate).formatMeasured(before, wide)
  expect(warning).toContain(before.label)
  expect(warning).toContain("948")
  expect(warning).toContain("960")
  expect(warning).not.toContain("<part>")
})
