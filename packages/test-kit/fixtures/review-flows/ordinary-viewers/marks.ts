/** Pointer positions are fractions of the drawing surface, rounded to whole CSS pixels when the drag runs. */
const drag = { from: { x: 0.2, y: 0.3 }, to: { x: 0.6, y: 0.45 } }

export const lifecycle = {
  image: { sample: "r-price", drag, created: "Saját képjelölés.", edited: "Átírt képjelölés." },
  variant: {
    sample: "r-carousel", option: "Nyilak a cím sorában", drag,
    comment: { label: "Új megjegyzés az egész tételhez", value: "Félkész hozzászólás." },
    decision: { label: "Megjegyzés vagy kért változtatás", value: "Félkész döntési megjegyzés." },
    created: "Saját változatjelölés.", edited: "Átírt változatjelölés.",
  },
  text: { sample: "r-shipping-text", quote: "fizetés előtt", created: "Saját szövegjelölés.", edited: "Átírt szövegjelölés." },
  video: { sample: "r-skeleton-video", time: 1.5, drag, timeOnly: "Csak időpont.", created: "Saját videójelölés.", edited: "Átírt videójelölés." },
} as const

export const persistence = {
  image: { sample: "r-price", drag, note: "két elem közé lóg" },
  text: { sample: "r-shipping-text", quote: "ingyen szállítunk", note: "Figyeld meg az ingyenes szállításra vonatkozó ígéretet." },
  video: { sample: "r-skeleton-video", time: 1.5, drag, note: "a fejléc itt hiányzik" },
} as const

/** Every sample used here offers an option a, and an accepted decision must name its option. */
export const decision = { outcome: "accepted", optionId: "a", note: "" } as const
