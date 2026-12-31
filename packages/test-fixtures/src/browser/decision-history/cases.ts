export const cases = ["history", "accent", "picture", "html", "restart"] as const
export type FixtureCase = typeof cases[number]

export const historyNotes = [
  "A címsor maradhat.",
  "A gomb helye még változzon.",
  "A betűköz így megfelelő.",
  "A kép mérete megfelelő.",
] as const

export const restartNotes = [
  "First ordinary decision.",
  "Admin page 1, 1280: A Leírás mező túl széles.",
  "Third ordinary decision.",
] as const

export const waitingIds = ["review-pending", "review-other-pending"]
export const prototypePictures = ["picture-2.svg", "picture-7.svg"] as const
