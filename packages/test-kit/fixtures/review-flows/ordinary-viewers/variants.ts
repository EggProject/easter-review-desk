const current = "picture-20.svg"
const options = {
  "Nyilak a kártyasor két szélén": "picture-17.svg",
  "Nyilak a cím sorában": "picture-18.svg",
  "Pontok a sor alatt": "picture-19.svg",
} as const

type Point = readonly [number, number]

interface Scene {
  readonly filename: string
  /** The sources of the pictures that appear after the action, in document order: the cards, then the dialog. */
  readonly sources: readonly string[]
  readonly enlarge?: string
  readonly draw?: { readonly from: Point; readonly to: Point; readonly note: string }
}

const cards = [current, ...Object.values(options)]

export const carousel = { sample: "r-carousel", current, options, cards } as const

export const scenes = {
  valtozatok: { filename: "valtozatok.png", sources: cards },
  nagyitas: {
    filename: "valtozatok-nagyitas.png", enlarge: "Nyilak a kártyasor két szélén",
    sources: [...cards, current, options["Nyilak a kártyasor két szélén"]],
  },
  jeloles: {
    filename: "jeloles-valtozat.png", enlarge: "Nyilak a cím sorában",
    draw: { from: [0.1, 0.3], to: [0.4, 0.7], note: "A kártyák széle levágva." },
    sources: [...cards, options["Nyilak a cím sorában"]],
  },
} as const satisfies Record<string, Scene>

export type VariantScene = Scene
