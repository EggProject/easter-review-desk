import { parity, viewport } from "../../../browser/prototype-parity/config.ts"
export const batch = {
  clock: "2026-12-11T21:30:00+01:00",
  colorScheme: parity.colorScheme,
  viewport: viewport,
  review: "r-admin-batch",
  approved: ["f-dashboard-390", "f-dashboard-1440", "f-products-390", "f-products-1440"],
  first: "f-product-edit-390",
  firstHeading: "Termék szerkesztése · 390 px",
  secondHeading: "Termék szerkesztése · 1440 px",
  second: "f-product-edit-1440",
  markNote: "A Leírás mező túl széles.",
  circleNote: "A Mentés gomb mobilon lelóg.",
  wholeNote: "A mezők közti köz mobilon túl nagy.",
  wide: { start: { x: 0.1, y: 0.55 }, end: { x: 0.9, y: 0.75 } },
  circle: { start: { x: 0.15, y: 0.5 }, end: { x: 0.85, y: 0.8 } },
} as const
