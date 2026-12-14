// Pinned expectations of the inbox suite: every list below is written out in full so a
// reordered or dropped row fails the comparison against the product.

export const INSTANT = "2026-12-11T21:30:00+01:00"

export interface ExpectedImage {
  readonly src: string
  readonly alt: string
}

export interface ExpectedOption {
  readonly label: string
  readonly description: string
  readonly recommended: boolean
}

export interface ExpectedComment {
  readonly text: string
  readonly waiting: string
}

export interface ExpectedReview {
  readonly title: string
  readonly question: string
  readonly badges: readonly string[]
  readonly images: readonly ExpectedImage[]
  readonly options: readonly ExpectedOption[]
  readonly comment: ExpectedComment
}

export const EXPECTED_REVIEWS: Readonly<Record<string, ExpectedReview>> = {
  "r-price": {
    title: "Terméklap: az Ár helye",
    question: "Az új elrendezés megfelel? Elfogadod?",
    badges: ["Előtte és utána", "SHOP-101", "s-w27", "42 perce", "2. kör"],
    images: [
      { src: "/api/media/picture-5.svg", alt: "1440 px széles képernyőkép" },
      { src: "/api/media/picture-10.svg", alt: "1440 px széles képernyőkép" },
    ],
    options: [
      {
        label: "Elfogadom az újat",
        description: "Az ár a gomb mellett marad a kártya alján.",
        recommended: true,
      },
      {
        label: "Maradjon a régi",
        description: "Az ár visszakerül a terméknév alá.",
        recommended: false,
      },
    ],
    comment: {
      text: "Az alsó elhelyezés könnyebben áttekinthető.",
      waiting: "42 perce",
    },
  },
  "r-checkout1": {
    title: "Pénztár 1. lépés: terv és megvalósítás",
    question:
      "A megvalósításból hiányzik az Ország mező. Javítsuk, vagy így megfelel?",
    badges: [
      "Terv és megvalósítás",
      "SHOP-102",
      "s-w22",
      "1 óra 10 perce",
      "Szélesség eltér",
    ],
    images: [
      { src: "/api/media/picture-12.svg", alt: "1440 px széles képernyőkép" },
      { src: "/api/media/picture-14.svg", alt: "1440 px széles képernyőkép" },
    ],
    options: [
      {
        label: "Megfelel a tervnek",
        description: "A hiányzó mező ellenére elfogadjuk az oldalt.",
        recommended: false,
      },
      {
        label: "Javítani kell",
        description: "Pótoljuk az Ország mezőt a pénztárban.",
        recommended: true,
      },
    ],
    comment: {
      text: "A külföldi címekhez szükségünk van erre a mezőre.",
      waiting: "1 óra 10 perce",
    },
  },
  "r-menu": {
    title: "Kategória menü mobilon",
    question: "Megfelel a kategória menü mobilon?",
    badges: ["Egy kép", "SHOP-102", "s-w27", "8 perce"],
    images: [
      { src: "/api/media/picture-50.svg", alt: "390 px széles képernyőkép" },
    ],
    options: [
      {
        label: "Rendben",
        description: "A mobil kategórialista jelenlegi formája marad.",
        recommended: false,
      },
      {
        label: "Változtatás kell",
        description: "Módosítjuk a mobil kategóriamenüt a visszajelzés alapján.",
        recommended: false,
      },
    ],
    comment: {
      text: "Nézd meg a kategóriasorokat és az alsó navigációt mobilon.",
      waiting: "8 perce",
    },
  },
  "r-text": {
    title: "A szállítási díj szövege",
    question: "A díjak szövege egyértelmű?",
    badges: ["Szöveg", "SHOP-102", "s-w27", "25 perce"],
    images: [],
    options: [
      {
        label: "Elfogadom a javasolt szöveget",
        description: "Az új díjtájékoztató kerül a pénztárba.",
        recommended: true,
      },
      {
        label: "Maradjon a jelenlegi",
        description: "A korábbi szállítási tájékoztató marad látható.",
        recommended: false,
      },
    ],
    comment: {
      text: "Nézd meg, érthetőbb-e az új díjtájékoztató.",
      waiting: "25 perce",
    },
  },
  "r-list-skeleton": {
    title: "Terméklista: helyőrző betöltés közben",
    question: "Megfelel a terméklista helyőrzője betöltés közben?",
    badges: ["Előtte és utána", "SHOP-102", "s-w27", "7 órája", "Az agentre vár"],
    images: [
      { src: "/api/media/picture-52.svg", alt: "1280 px széles képernyőkép" },
      { src: "/api/media/picture-9.svg", alt: "1280 px széles képernyőkép" },
    ],
    options: [
      {
        label: "Rendben van így",
        description: "A bemutatott helyőrző alakja elfogadást kap.",
        recommended: false,
      },
      {
        label: "Változtatás kell",
        description: "A terméklista helyőrzőjét átdolgozzuk.",
        recommended: false,
      },
    ],
    comment: {
      text: "Nézd meg, hogyan tér el a helyőrző a betöltött kártyáktól.",
      waiting: "7 órája",
    },
  },
}

export interface ExpectedGroup {
  readonly heading: string | null
  readonly ids: readonly string[]
}

export const WAITING_BY_ISSUE_OLDEST: readonly ExpectedGroup[] = [
  { heading: "SHOP-102 Pénztár lépései (3)", ids: ["r-checkout1", "r-text", "r-menu"] },
  { heading: "SHOP-101 Termékkártya és terméklista (1)", ids: ["r-price"] },
]

export const WAITING_BY_ISSUE_NEWEST: readonly ExpectedGroup[] = [
  { heading: "SHOP-102 Pénztár lépései (3)", ids: ["r-menu", "r-text", "r-checkout1"] },
  { heading: "SHOP-101 Termékkártya és terméklista (1)", ids: ["r-price"] },
]

export const WAITING_BY_SESSION_OLDEST: readonly ExpectedGroup[] = [
  { heading: "s-w22 (1)", ids: ["r-checkout1"] },
  { heading: "s-w27 (3)", ids: ["r-price", "r-text", "r-menu"] },
]

export const WAITING_BY_SESSION_NEWEST: readonly ExpectedGroup[] = [
  { heading: "s-w27 (3)", ids: ["r-menu", "r-text", "r-price"] },
  { heading: "s-w22 (1)", ids: ["r-checkout1"] },
]

export const WAITING_BY_KIND_OLDEST: readonly ExpectedGroup[] = [
  { heading: "Terv és megvalósítás (1)", ids: ["r-checkout1"] },
  { heading: "Előtte és utána (1)", ids: ["r-price"] },
  { heading: "Szöveg (1)", ids: ["r-text"] },
  { heading: "Egy kép (1)", ids: ["r-menu"] },
]

export const WAITING_BY_KIND_NEWEST: readonly ExpectedGroup[] = [
  { heading: "Egy kép (1)", ids: ["r-menu"] },
  { heading: "Szöveg (1)", ids: ["r-text"] },
  { heading: "Előtte és utána (1)", ids: ["r-price"] },
  { heading: "Terv és megvalósítás (1)", ids: ["r-checkout1"] },
]

export const WAITING_BY_NONE_OLDEST: readonly ExpectedGroup[] = [
  { heading: null, ids: ["r-checkout1", "r-price", "r-text", "r-menu"] },
]

export const ALL_BY_ISSUE_OLDEST: readonly ExpectedGroup[] = [
  { heading: "SHOP-101 Termékkártya és terméklista (2)", ids: ["r-price-size", "r-price"] },
  { heading: "SHOP-102 Pénztár lépései (5)", ids: ["r-checkout3", "r-list-skeleton", "r-checkout1", "r-text", "r-menu"] },
]

export const ALL_BY_KIND_OLDEST: readonly ExpectedGroup[] = [
  { heading: "Előtte és utána (3)", ids: ["r-price-size", "r-list-skeleton", "r-price"] },
  { heading: "Terv és megvalósítás (2)", ids: ["r-checkout3", "r-checkout1"] },
  { heading: "Szöveg (1)", ids: ["r-text"] },
  { heading: "Egy kép (1)", ids: ["r-menu"] },
]

export const WAITING_AGENT_BY_ISSUE_OLDEST: readonly ExpectedGroup[] = [
  { heading: "SHOP-102 Pénztár lépései (1)", ids: ["r-list-skeleton"] },
]

export const SESSION_W27_BY_ISSUE_OLDEST: readonly ExpectedGroup[] = [
  { heading: "SHOP-101 Termékkártya és terméklista (1)", ids: ["r-price"] },
  { heading: "SHOP-102 Pénztár lépései (2)", ids: ["r-text", "r-menu"] },
]

export const SESSION_W27_BY_ISSUE_NEWEST: readonly ExpectedGroup[] = [
  { heading: "SHOP-102 Pénztár lépései (2)", ids: ["r-menu", "r-text"] },
  { heading: "SHOP-101 Termékkártya és terméklista (1)", ids: ["r-price"] },
]

export const SESSION_W22_BY_ISSUE_OLDEST: readonly ExpectedGroup[] = [
  { heading: "SHOP-102 Pénztár lépései (1)", ids: ["r-checkout1"] },
]

export const ISSUE_SHOP_101_OLDEST: readonly ExpectedGroup[] = [
  { heading: "SHOP-101 Termékkártya és terméklista (1)", ids: ["r-price"] },
]

export const KIND_SINGLE_AND_TEXT_OLDEST: readonly ExpectedGroup[] = [
  { heading: "SHOP-102 Pénztár lépései (2)", ids: ["r-text", "r-menu"] },
]

export const KIND_SINGLE_AND_TEXT_NEWEST: readonly ExpectedGroup[] = [
  { heading: "SHOP-102 Pénztár lépései (2)", ids: ["r-menu", "r-text"] },
]

export const SIDEBAR_COUNTS = [
  { label: "Várakozók", count: "4" },
  { label: "Döntések", count: null },
  { label: "Beküldések", count: null },
  { label: "SHOP-101 Termékkártya és terméklista", count: "1" },
  { label: "SHOP-102 Pénztár lépései", count: "3" },
] as const
