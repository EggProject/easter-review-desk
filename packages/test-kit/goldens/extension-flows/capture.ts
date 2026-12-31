import rowTwenty from "../html-mark-capture/row-twenty.json" with { type: "json" }

export type Rgba = readonly [number, number, number, number]

export interface Sample {
  readonly name: string
  readonly x: number
  readonly y: number
  readonly rgba: Rgba
}

const highlight: Rgba = [255, 243, 163, 255]
const thumb: Rgba = [193, 193, 193, 255]
const track: Rgba = [250, 250, 250, 255]

// bovitmeny-jeloles-kep.png (issue lines 519 and 557). The reference is the prototype's own 390 x 699 picture
// from the approved capture. Its yellow row band spans x 18 to 341 and y 92 to 130, the list thumb crosses y 108 and
// the page thumb crosses y 300. The corner samples sit on the band edge, where a drawn selection frame would show.
export const rawCapture = {
  filename: "bovitmeny-jeloles-kep.png",
  published: "packages/test-kit/goldens/extension-flows/bovitmeny-jeloles-kep.png",
  reference: { width: rowTwenty.referenceWidth, height: rowTwenty.referenceHeight },
  samples: [
    { name: "row 20 highlight", x: 100, y: 111, rgba: highlight },
    { name: "row 20 highlight left", x: 30, y: 111, rgba: highlight },
    { name: "row 20 highlight right", x: 330, y: 111, rgba: highlight },
    { name: "row 20 edge top left", x: 18, y: 92, rgba: highlight },
    { name: "row 20 edge top right", x: 330, y: 92, rgba: highlight },
    { name: "row 20 edge bottom left", x: 18, y: 130, rgba: highlight },
    { name: "row 20 edge bottom right", x: 330, y: 130, rgba: highlight },
    { name: "list scrollbar thumb", x: 350, y: 108, rgba: thumb },
    { name: "list scrollbar track", x: 350, y: 60, rgba: track },
    { name: "page scrollbar thumb", x: 383, y: 300, rgba: thumb },
    { name: "page scrollbar track", x: 383, y: 600, rgba: track },
  ],
} as const satisfies { readonly samples: readonly Sample[] } & Record<string, unknown>

function color(values: readonly number[]): Rgba {
  const [r, g, b, a] = values
  if (r === undefined || g === undefined || b === undefined || a === undefined) throw new Error("Expected four color channels")
  return [r, g, b, a]
}

// The product's own colors at the same three content points, shared with the html-mark-capture suite.
export const productColors = {
  row: color(rowTwenty.row),
  listScrollbar: color(rowTwenty.listScrollbar),
  pageScrollbar: color(rowTwenty.pageScrollbar),
} as const

export const rawScene = {
  row: "20. termék",
  visibleRows: rowTwenty.visibleRows,
  listScrollTop: 850,
  width: "390 px",
  note: "ez a gomb mobilon lelóg",
} as const
