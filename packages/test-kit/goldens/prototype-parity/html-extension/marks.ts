import { parity, pngSize } from "../../../browser/prototype-parity/config.ts"
// Issue lines 464 and 466: both HTML marking scenes are 1440 x 1560 CSS pixels at DPR 2.
export const markScene = {
  viewport: parity.stacked,
  png: pngSize(parity.stacked),
  session: "s-w27",
} as const

const footerButton = { x: 16, y: 3040, width: 478, height: 64 }
// run111 overlay_blur, as for bekuldesek-hozzarendeles.png: under the open dialog's backdrop blur the footer
// button label also changes rows 3038 and 3039 and the row below the button (measured x 62 to 447, y 3038 to 3100).
const blurredFooter = { x: 16, y: 3038, width: 478, height: 67 }

// The OA2 rectangle of each scene: the dialog's backdrop blur spreads the session label.
export const markScenes = [
  { filename: "jeloles-html.png", mask: footerButton, rectangles: [{ x: 1025, y: 218, width: 122, height: 17 }] },
  { filename: "jeloles-html-kep.png", mask: blurredFooter, rectangles: [{ x: 1006, y: 208, width: 159, height: 40 }] },
] as const

// The sample's two agent marks and the new own mark, in list order.
export const ownership = [
  { n: "1", author: "Agent", edit: false, remove: false },
  { n: "2", author: "Agent", edit: false, remove: false },
  { n: "3", author: "Te", edit: true, remove: true },
] as const
