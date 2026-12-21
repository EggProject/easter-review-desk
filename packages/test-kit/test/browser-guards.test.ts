import { expect, it } from "@effect/vitest"
import { isFixtureReview, isFixtureIssue } from "../browser/app-shell/bundle.ts"
import { isRecordedColour } from "../browser/chrome-driver/colours.ts"
import { isDecisionLine } from "../browser/decision-panel/guards.ts"
import { isServeLine } from "../browser/html-anchor/marks.ts"
import { isFixture } from "../browser/html-serving/guards.ts"
import { isViewerLine, isRawSnapshot, isHtmlServiceLine } from "../browser/html-viewer/guards.ts"
import { isCropMeasurements, isInteriorGolden } from "../browser/image-crops/guards.ts"
import { isCheckoutWidthShot } from "../browser/inbox/fixture.ts"
import { isInboxLine } from "../browser/inbox/guards.ts"
import { isMediaLine } from "../browser/media-http/guards.ts"
import { hasRegistration } from "../src/stdio/registration.ts"
import { isElementRect } from "../src/guards.ts"
import { checkShape } from "./guard-cases.ts"

it("validates service output and fixture fields independently", () => {
  checkShape(value => isFixtureReview(value), { id: "", status: "", title: "" })
  checkShape(value => isFixtureIssue(value), { key: "" })
  checkShape(value => isDecisionLine(value), { url: "", reviews: { a: "" } })
  expect(isDecisionLine({ url: "", reviews: { a: 1 } })).toBe(false)
  checkShape(value => isInboxLine(value), { url: "" })
  checkShape(value => isMediaLine(value), { url: "", png: "", video: "" })
  checkShape(value => isServeLine(value), { url: "", token: "a".repeat(32) })
  for (const token of ["a".repeat(31), "a".repeat(33), "z".repeat(32)]) expect(isServeLine({ url: "", token })).toBe(false)
  checkShape(value => isFixture(value), { desk: "", entry: "", targetId: "", targetData: {} })
  expect(isFixture({ desk: "", entry: "", targetId: "", targetData: 1 })).toBe(false)
  expect(isFixture({ desk: "", entry: "", targetId: "", targetData: [] })).toBe(true)
  expect(isInboxLine(Object.assign([], { url: "" }))).toBe(false)
  checkShape(value => isHtmlServiceLine(value), { desk: "", entry: "" })
  checkShape(value => isViewerLine(value), { url: "", htmlOrigin: "", reviewIds: { a: "" } })
  expect(isViewerLine({ url: "", htmlOrigin: "", reviewIds: { a: 1 } })).toBe(false)
  checkShape(value => isRawSnapshot(value), { reviews: [{}] })
  expect(isViewerLine({ url: "", htmlOrigin: "", reviewIds: [] })).toBe(false)
  expect(isRawSnapshot({ reviews: [] })).toBe(true)
  expect(isRawSnapshot({ reviews: [[]] })).toBe(false)
  expect(isRawSnapshot({ reviews: [1] })).toBe(false)
  checkShape(value => hasRegistration(value), { register: () => undefined })
})

it("validates measured images, colours and crop samples", () => {
  const shot = { id: "", src: "", width: 390, measuredWidth: 400 }
  checkShape(value => isCheckoutWidthShot(value), shot)
  expect(isCheckoutWidthShot({ ...shot, width: 400 })).toBe(false)
  expect(isCheckoutWidthShot({ ...shot, measuredWidth: 390 })).toBe(false)
  const point = { point: "", x: 0, y: 0, colour: "#12abcd" }
  checkShape(value => isRecordedColour(value), point)
  for (const colour of ["#fff", "#ABCDEF", "abcdef"]) expect(isRecordedColour({ ...point, colour })).toBe(false)
  const area = { left: 0, top: 0, width: 1, height: 1 }
  checkShape(value => isElementRect(value), area)
  checkShape(value => isInteriorGolden(value), { area, width: 1, height: 1, rgba: [0] }, true)
  checkShape(value => isCropMeasurements(value), {
    sourceWidth: 1, sourceHeight: 1, interiorWidth: 1, interiorHeight: 1, interiorRgba: [0],
    cornerWidth: 1, cornerHeight: 1, cornerRgba: [0], sourcePixel: [0],
  }, true)
})
