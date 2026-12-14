// Pinned expectations of the inbox suite: every list below is written out in full so a
// reordered or dropped row fails the comparison against the product.

export const INSTANT = "2026-12-11T21:30:00+01:00"

export const SESSION_IDS = ["s-w22", "s-w27"] as const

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
    title: "Termékkártya: az ár helye",
    question:
      "Az új elrendezésben az ár a kártya alján, a Kosárba gomb mellett áll. Elfogadod?",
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
  "r-checkout3": {
    title: "Pénztár 3. lépés: szállítási módok",
    question: "A szállítási módok lépése megfelel a tervnek?",
    badges: [
      "Terv és megvalósítás",
      "SHOP-102",
      "s-w22",
      "1 napja",
      "2. kör",
      "Eldöntve",
    ],
    images: [
      { src: "/api/media/picture-53.svg", alt: "1440 px széles képernyőkép" },
      { src: "/api/media/picture-54.svg", alt: "1440 px széles képernyőkép" },
    ],
    options: [
      {
        label: "Megfelel a tervnek",
        description: "A szállítási lépést a tervnek megfelelőnek fogadjuk el.",
        recommended: false,
      },
      {
        label: "Javítani kell",
        description: "A szállítási lépés további javítást kap.",
        recommended: false,
      },
    ],
    comment: {
      text: "Nézd meg a szállítási lépés tervét és megvalósítását.",
      waiting: "1 napja",
    },
  },
  "r-price-size": {
    title: "Termékkártya: az ár mérete",
    question: "Elfogadod a nagyobb árat a termékkártyán?",
    badges: ["Előtte és utána", "SHOP-101", "s-w27", "2 napja", "Felülírva"],
    images: [
      { src: "/api/media/picture-2.svg", alt: "390 px széles képernyőkép" },
      { src: "/api/media/picture-7.svg", alt: "390 px széles képernyőkép" },
    ],
    options: [
      {
        label: "Elfogadom az újat",
        description: "A nagyobb méretű ár kerülne a termékkártyára.",
        recommended: false,
      },
      {
        label: "Maradjon a régi",
        description: "A korábbi méretű ár maradna a kártyán.",
        recommended: false,
      },
    ],
    comment: {
      text: "Nézd meg az ár méretét a két termékkártyán.",
      waiting: "2 napja",
    },
  },
}

export interface ExpectedList {
  readonly headings: readonly string[]
  readonly ids: readonly string[]
}

export const WAITING_BY_ISSUE_OLDEST: ExpectedList = {
  headings: [
    "SHOP-102 Pénztár lépései (3)",
    "SHOP-101 Termékkártya és terméklista (1)",
  ],
  ids: ["r-checkout1", "r-text", "r-menu", "r-price"],
}

export const WAITING_BY_ISSUE_NEWEST: ExpectedList = {
  headings: [
    "SHOP-102 Pénztár lépései (3)",
    "SHOP-101 Termékkártya és terméklista (1)",
  ],
  ids: ["r-menu", "r-text", "r-checkout1", "r-price"],
}

export const WAITING_BY_SESSION_OLDEST: ExpectedList = {
  headings: ["s-w22 (1)", "s-w27 (3)"],
  ids: ["r-checkout1", "r-price", "r-text", "r-menu"],
}

export const WAITING_BY_SESSION_NEWEST: ExpectedList = {
  headings: ["s-w27 (3)", "s-w22 (1)"],
  ids: ["r-menu", "r-text", "r-price", "r-checkout1"],
}

export const WAITING_BY_KIND_OLDEST: ExpectedList = {
  headings: [
    "Terv és megvalósítás (1)",
    "Előtte és utána (1)",
    "Szöveg (1)",
    "Egy kép (1)",
  ],
  ids: ["r-checkout1", "r-price", "r-text", "r-menu"],
}

export const WAITING_BY_KIND_NEWEST: ExpectedList = {
  headings: [
    "Egy kép (1)",
    "Szöveg (1)",
    "Előtte és utána (1)",
    "Terv és megvalósítás (1)",
  ],
  ids: ["r-menu", "r-text", "r-price", "r-checkout1"],
}

export const WAITING_BY_NONE_OLDEST: ExpectedList = {
  headings: [],
  ids: ["r-checkout1", "r-price", "r-text", "r-menu"],
}

export const ALL_BY_ISSUE_OLDEST: ExpectedList = {
  headings: [
    "SHOP-101 Termékkártya és terméklista (2)",
    "SHOP-102 Pénztár lépései (5)",
  ],
  ids: [
    "r-price-size",
    "r-price",
    "r-checkout3",
    "r-list-skeleton",
    "r-checkout1",
    "r-text",
    "r-menu",
  ],
}

export const WAITING_AGENT_BY_ISSUE_OLDEST: ExpectedList = {
  headings: ["SHOP-102 Pénztár lépései (1)"],
  ids: ["r-list-skeleton"],
}

export const SESSION_W27_BY_ISSUE_OLDEST: ExpectedList = {
  headings: [
    "SHOP-101 Termékkártya és terméklista (1)",
    "SHOP-102 Pénztár lépései (2)",
  ],
  ids: ["r-price", "r-text", "r-menu"],
}

export const SESSION_W22_BY_ISSUE_OLDEST: ExpectedList = {
  headings: ["SHOP-102 Pénztár lépései (1)"],
  ids: ["r-checkout1"],
}

export const ISSUE_SHOP_101_OLDEST: ExpectedList = {
  headings: ["SHOP-101 Termékkártya és terméklista (1)"],
  ids: ["r-price"],
}

export const KIND_SINGLE_AND_TEXT_OLDEST: ExpectedList = {
  headings: ["SHOP-102 Pénztár lépései (2)"],
  ids: ["r-text", "r-menu"],
}

export const KIND_SINGLE_AND_TEXT_NEWEST: ExpectedList = {
  headings: ["SHOP-102 Pénztár lépései (2)"],
  ids: ["r-menu", "r-text"],
}

export const SIDEBAR_COUNTS = [
  { label: "Várakozók", count: "4" },
  { label: "Döntések", count: null },
  { label: "Beküldések", count: null },
  { label: "SHOP-101 Termékkártya és terméklista", count: "1" },
  { label: "SHOP-102 Pénztár lépései", count: "3" },
] as const
