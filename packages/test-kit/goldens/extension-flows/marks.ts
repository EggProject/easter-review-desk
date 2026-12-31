import { flows, pngSize } from "@easter-review-desk/test-fixtures/browser/extension-flows/config"
// Issue lines 464 and 466: both HTML marking scenes are 1440 x 1560 CSS pixels at DPR 2.
export const markScene = {
  viewport: flows.stacked,
  png: pngSize(flows.stacked),
  session: "s-w27",
} as const

// The product's footer button on the tall marking page.
export const markFooter = { x: 16, y: 3040, width: 478, height: 64 }

// The sample's two agent marks and the new own mark, in list order.
export const ownership = [
  { n: "1", author: "Agent", edit: false, remove: false },
  { n: "2", author: "Agent", edit: false, remove: false },
  { n: "3", author: "Te", edit: true, remove: true },
] as const
