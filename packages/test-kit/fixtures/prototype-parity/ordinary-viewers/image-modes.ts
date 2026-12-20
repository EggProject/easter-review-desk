import { parity } from "../../../browser/prototype-parity/config.ts"
export type Point = { readonly x: number; readonly y: number }

export interface ModeScene {
  readonly filename: string
  readonly sample: string
  /** The width button pressed after opening, when the sample does not open on it. */
  readonly width?: number
  /** The view buttons pressed in order. */
  readonly views: readonly string[]
  readonly viewport?: { readonly width: number; readonly height: number }
  readonly draw?: { readonly from: Point; readonly to: Point; readonly color: string; readonly note: string }
}

export const huzo: ModeScene = { filename: "keppar-huzo.png", sample: "r-price", views: ["Húzó"] }

export const kulonbseg: ModeScene = { filename: "keppar-kulonbseg.png", sample: "r-price", views: ["Húzó", "Különbség"] }

export const figyelmeztetes: ModeScene = { filename: "figyelmeztetes.png", sample: "r-checkout1", width: 390, views: [] }

export const mobil: ModeScene = {
  filename: "keppar-mobil.png", sample: "r-price", views: [], viewport: parity.mobile,
}

export const szin: ModeScene = {
  filename: "jeloles-szin.png", sample: "r-price", views: [],
  draw: { from: { x: 0.1, y: 0.5 }, to: { x: 0.62, y: 0.58 }, color: "Zöld", note: "Az ár és a gomb között kevés a hely." },
}

/** The four image kinds with the width they open on and their state labels. */
export const kinds = [
  { sample: "r-price", kind: "before-after", width: 390, labels: ["Előtte", "Utána"] },
  { sample: "r-checkout1", kind: "spec-vs-result", width: 1440, labels: ["Terv", "Megvalósítás"] },
  { sample: "r-cart", kind: "reference-vs-ours", width: 1440, labels: ["Referencia", "A miénk"] },
  { sample: "r-menu", kind: "single", width: 390, labels: ["Mostani állapot"] },
] as const

export const views = ["Egymás mellett", "Egymás alatt", "Húzó", "Áttűnés", "Különbség"] as const

export const sizes = ["Illesztés", "100%", "200%"] as const

/** The pair of the checkout sample whose second picture is uploaded 400 pixels wide under a declared 390. */
export const mismatch = { sample: "r-checkout1", declared: 390, measured: 400, label: "Megvalósítás" } as const

/** The picture of the mismatch sample, as the control upload leaves it untouched. */
export const equalWidth = { file: "picture-13.png", measured: 390 } as const
