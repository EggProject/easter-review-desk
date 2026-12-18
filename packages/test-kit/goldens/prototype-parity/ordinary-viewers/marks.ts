/** Both directions of the shape and color edit. */
export const looks = {
  rect: { color: "blue", shape: "rect" },
  ellipse: { color: "green", shape: "ellipse" },
} as const

export const targets = {
  image: { sideId: "b", width: 390 },
  variant: { optionId: "b" },
} as const

/** Offsets in the after text of r-shipping-text, counted by hand from the prototype sample. */
export const passages = {
  "fizetés előtt": { side: "after", start: 64, end: 77, quote: "fizetés előtt" },
  "ingyen szállítunk": { side: "after", start: 108, end: 125, quote: "ingyen szállítunk" },
} as const

export const rows = {
  image: "Te · Utána",
  text: { own: "Te · Javasolt szöveg", agent: "Agent · Javasolt szöveg" },
  video: "Te",
} as const

export const noFrame = { x: 0, y: 0, w: 0, h: 0 } as const
export const fullCrop = { x: 0, y: 0, w: 1, h: 1 } as const
