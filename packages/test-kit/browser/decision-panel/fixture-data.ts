// The fixed data of the decision panel suite: the items, their upload meta, the controlled arrival
// time and clock, and the writes seeded before the browser opens.

export const CLOCK = "2026-05-14T10:25:00.000Z"
export const ARRIVED_LONG_AGO = "2026-05-14T09:40:00.000Z"
export const ISSUE = { key: "SHOP-101", title: "Termékkártya és terméklista" }
export const SESSION = "s-w27"
export const IMAGE = "kartya.png"
export const IMAGE_WIDTH = 1

const IMAGE_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="

export function imageBytes(): Uint8Array<ArrayBuffer> {
  return new Uint8Array(Buffer.from(IMAGE_BASE64, "base64"))
}

export interface UploadPicture {
  readonly path: string
  readonly width: number
  readonly commit: string
}

export interface UploadOption {
  readonly id: string
  readonly label: string
  readonly description: string
  readonly recommended: boolean
  readonly image: UploadPicture
}

export interface UploadText {
  readonly label: string
  readonly text: string
}

export interface UploadMeta {
  readonly sessionId: string
  readonly title: string
  readonly question: string
  readonly kind: "variants" | "text"
  readonly issueKey: string
  readonly page: string
  readonly tags: ReadonlyArray<string>
  readonly options?: ReadonlyArray<UploadOption>
  readonly before?: UploadText
  readonly after?: UploadText
  readonly summary?: string
  readonly reviewId?: string
}

export interface FixtureItem {
  readonly name: string
  readonly createdAt: string
  readonly meta: UploadMeta
}

const picture: UploadPicture = { path: IMAGE, width: IMAGE_WIDTH, commit: "a1b2c3d" }

function options(
  first: { id: string; label: string; description: string },
  second: { id: string; label: string; description: string }
): ReadonlyArray<UploadOption> {
  return [
    { ...first, recommended: false, image: picture },
    { ...second, recommended: true, image: picture },
  ]
}

function text(title: string, question: string, page: string): UploadMeta {
  return {
    sessionId: SESSION,
    title,
    question,
    kind: "text",
    issueKey: ISSUE.key,
    page,
    tags: [],
    before: { label: "Mostani", text: "A súgó a kártya alatt, a lista alján nyílik meg." },
    after: { label: "Javasolt", text: "A súgó a képernyő jobb szélén, a lista mellett nyílik meg." },
  }
}

export const ITEMS: ReadonlyArray<FixtureItem> = [
  {
    name: "r-price",
    createdAt: "2026-05-14T10:00:00.000Z",
    meta: {
      sessionId: SESSION,
      title: "Árkártya a terméklistán",
      question: "A gomb a kártyán belül marad 1280 képponton?",
      kind: "variants",
      issueKey: ISSUE.key,
      page: "Pénztár",
      tags: ["mobil", "kosár"],
      options: options(
        { id: "also", label: "Alsó gomb", description: "A kártya alján, a szélétől 12 képpontra." },
        { id: "felso", label: "Felső gomb", description: "A cím alatt, a kép felső sarkában." }
      ),
    },
  },
  {
    name: "r-plain",
    createdAt: ARRIVED_LONG_AGO,
    meta: text("Súgó a terméklistán", "Hol nyíljon meg a súgó?", "Pénztár"),
  },
  {
    name: "r-change",
    createdAt: "2026-05-14T10:05:00.000Z",
    meta: {
      sessionId: SESSION,
      title: "Mentés gomb a terméklistán",
      question: "Hova kerüljön a mentés gomb?",
      kind: "variants",
      issueKey: ISSUE.key,
      page: "Terméklista",
      tags: ["mobil"],
      options: options(
        { id: "save", label: "Mentés gomb", description: "A kártya alján, a lista fölött." },
        { id: "link", label: "Hivatkozás gomb", description: "A cím mellett, a sor jobb végén." }
      ),
    },
  },
  {
    name: "r-change-next",
    createdAt: "2026-05-14T10:06:00.000Z",
    meta: text("Kosár összegzése", "Jó a kosár összegzése?", "Kosár"),
  },
  {
    name: "r-modify",
    createdAt: "2026-05-14T10:20:00.000Z",
    meta: {
      sessionId: SESSION,
      title: "Akciós jelvény a kártyán",
      question: "Hova kerüljön az akciós jelvény?",
      kind: "variants",
      issueKey: ISSUE.key,
      page: "Terméklista",
      tags: ["kosár"],
      options: options(
        { id: "badge", label: "Jelvény a címen", description: "A cím mellett, kisebb betűvel." },
        { id: "row", label: "Külön sorban", description: "A cím alatt, saját sorban." }
      ),
    },
  },
  {
    name: "r-modify-next",
    createdAt: "2026-05-14T10:21:00.000Z",
    meta: text("Szállítási sáv", "Jó a szállítási sáv szövege?", "Kosár"),
  },
  {
    name: "r-modify-unselected",
    createdAt: "2026-05-14T10:22:00.000Z",
    meta: {
      sessionId: SESSION,
      title: "Ár a kártyán",
      question: "Hova kerüljön az ár?",
      kind: "variants",
      issueKey: ISSUE.key,
      page: "Terméklista",
      tags: ["kosár"],
      options: options(
        { id: "top", label: "Ár felül", description: "A cím fölött." },
        { id: "bottom", label: "Ár alul", description: "A gomb fölött." }
      ),
    },
  },
  {
    name: "r-reject",
    createdAt: "2026-05-14T10:30:00.000Z",
    meta: {
      sessionId: SESSION,
      title: "Kártyák szélessége",
      question: "Hogyan álljanak a kártyák a listában?",
      kind: "variants",
      issueKey: ISSUE.key,
      page: "Terméklista",
      tags: ["mobil", "kosár"],
      options: options(
        { id: "wide", label: "Széles kártya", description: "Két termék egy sorban." },
        { id: "narrow", label: "Keskeny kártya", description: "Egy termék egy sorban." }
      ),
    },
  },
  {
    name: "r-reject-next",
    createdAt: "2026-05-14T10:31:00.000Z",
    meta: text("Kedvencek gomb", "A kedvencek gomb a kártyán legyen?", "Terméklista"),
  },
  {
    name: "r-comment",
    createdAt: "2026-05-14T10:40:00.000Z",
    meta: text("Kártya magassága", "Jó a kártya magassága 1280 képponton?", "Terméklista"),
  },
  {
    name: "r-rounds",
    createdAt: "2026-05-14T10:15:00.000Z",
    meta: {
      ...text("A súgó helye", "Hol nyíljon meg a súgó?", "Pénztár"),
      summary: "a súgó a kártya alatt nyílik meg",
    },
  },
  {
    name: "r-guard",
    createdAt: "2026-05-14T10:45:00.000Z",
    meta: text("Kosár ikon", "A kosár ikon a fejlécben legyen?", "Terméklista"),
  },
  {
    name: "r-refusal-decision",
    createdAt: "2026-05-14T10:46:00.000Z",
    meta: text("Gomb színe", "Jó a gomb színe?", "Terméklista"),
  },
  {
    name: "r-refusal-comment",
    createdAt: "2026-05-14T10:47:00.000Z",
    meta: text("Kártya kerete", "Jó a kártya kerete?", "Terméklista"),
  },
  {
    name: "r-held-comment",
    createdAt: "2026-05-14T10:48:00.000Z",
    meta: text("Cím betűmérete", "Jó a cím betűmérete?", "Terméklista"),
  },
  {
    name: "r-held-decision",
    createdAt: "2026-05-14T10:49:00.000Z",
    meta: text("Kártya árnyéka", "Jó a kártya árnyéka?", "Terméklista"),
  },
  {
    name: "r-held-decision-next",
    createdAt: "2026-05-14T10:50:00.000Z",
    meta: text("Kezdőlap gomb", "Jó a kezdőlap gomb?", "Terméklista"),
  },
  {
    name: "r-unreadable-decision",
    createdAt: "2026-05-14T10:51:00.000Z",
    meta: text("Lábléc szövege", "Jó a lábléc szövege?", "Terméklista"),
  },
  {
    name: "r-unreadable-comment",
    createdAt: "2026-05-14T10:52:00.000Z",
    meta: text("Sorok távolsága", "Jó a sorok távolsága?", "Terméklista"),
  },
]

export const SETS: Readonly<Record<string, ReadonlyArray<string>>> = {
  controls: ["r-price"],
  facts: ["r-price", "r-plain"],
  plain: ["r-plain"],
  accept: ["r-change", "r-change-next"],
  changes: ["r-modify", "r-modify-next"],
  changesUnselected: ["r-modify-unselected"],
  reject: ["r-reject", "r-reject-next"],
  comments: ["r-comment"],
  rounds: ["r-rounds"],
  guard: ["r-guard"],
  refusalDecision: ["r-refusal-decision"],
  refusalComment: ["r-refusal-comment"],
  heldComment: ["r-held-comment"],
  heldDecision: ["r-held-decision", "r-held-decision-next"],
  unreadableDecision: ["r-unreadable-decision"],
  unreadableComment: ["r-unreadable-comment"],
}

export const AGENT_COMMENT = "A kártya alja 1280 képponton lecsúszik."
export const ROUND_NOTE = "Tedd beljebb a gombot 1280-on."
export const SECOND_ROUND_SUMMARY = "a súgó a jobb szélen nyílik meg"

export function itemNamed(name: string): FixtureItem {
  const item = ITEMS.find((entry) => entry.name === name)
  if (item === undefined) throw new Error(`no fixture item: ${name}`)
  return item
}
