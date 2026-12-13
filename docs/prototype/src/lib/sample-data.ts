import clip from "@/assets/samples/skeleton-load.mp4"
import { sideText } from "./mark-view"
import { wordDiff } from "./review-logic"
import { sampleBundle } from "./sample-html"
import {
  ADMIN_PAGES,
  renderSampleScreen,
  svgToDataUrl,
  type SamplePage,
} from "./sample-screens"
import type {
  Decision,
  DeskState,
  HtmlReview,
  ImageReview,
  Marker,
  Option,
  Outcome,
  Review,
  ReviewStatus,
  Round,
  Shot,
  Submission,
} from "./types"

export const SAMPLE_NOW = "2026-12-11T21:30:00+01:00"
export const ARRIVAL_REVIEW_ID = "r-header-badge"
const minutesAgo = (n: number): string =>
  new Date(Date.parse(SAMPLE_NOW) - n * 60000).toISOString()
function buildShot(args: {
  id: string
  page: SamplePage
  variant: string
  width: number
  capturedAt: string
  commit: string
  stale?: boolean
  measuredWidth?: number
}): Shot {
  const picture = renderSampleScreen(args)
  return {
    id: args.id,
    src: svgToDataUrl(picture.svg),
    width: args.width,
    measuredWidth: args.measuredWidth ?? args.width,
    height: picture.height,
    capturedAt: args.capturedAt,
    commit: args.commit,
    stale: args.stale ?? false,
  }
}
const sessions: DeskState["sessions"] = [
  { id: "s-coord", name: "koordinátor", role: "coordinator" },
  ...[22, 27, 30].map((n) => ({
    id: `s-w${n}`,
    name: `munkás ${n}`,
    role: "worker" as const,
  })),
]
const issues: DeskState["issues"] = [
  { key: "SHOP-101", title: "Termékkártya és terméklista" },
  { key: "SHOP-102", title: "Pénztár lépései" },
  { key: "SHOP-103", title: "Betöltési állapotok" },
  { key: "SHOP-104", title: "Admin felület" },
  { key: "SHOP-105", title: "Szövegek és díjak" },
]
const decisionRows: {
  id: string
  reviewId: string
  round: number
  outcome: Outcome
  optionId?: string
  age: number
  note: string
}[] = [
  {
    id: "D-0008",
    reviewId: "r-carousel",
    round: 1,
    outcome: "rejected",
    age: 180,
    note: "A sor alatti nyíl magasságot foglal, ez így nem jó.",
  },
  {
    id: "D-0007",
    reviewId: "r-price",
    round: 1,
    outcome: "rejected",
    age: 300,
    note: "Az ár rossz helyen van, nem csak a mérete a gond.",
  },
  {
    id: "D-0006",
    reviewId: "r-list-skeleton",
    round: 1,
    outcome: "accepted-with-changes",
    optionId: "a",
    age: 360,
    note: "A helyőrző kövesse a kártyák alakját, ne három kocka legyen.",
  },
  {
    id: "D-0005",
    reviewId: "r-checkout3",
    round: 2,
    outcome: "accepted",
    optionId: "a",
    age: 1500,
    note: "",
  },
  {
    id: "D-0004",
    reviewId: "r-admin-dashboard",
    round: 2,
    outcome: "accepted",
    optionId: "a",
    age: 1560,
    note: "",
  },
  {
    id: "D-0003",
    reviewId: "r-price-size",
    round: 1,
    outcome: "rejected",
    age: 2880,
    note: "Nem a méret a gond, hanem a hely.",
  },
  {
    id: "D-0002",
    reviewId: "r-checkout3",
    round: 1,
    outcome: "rejected",
    age: 2940,
    note: "Hiányzik a szállítási díj a módok mellől.",
  },
  {
    id: "D-0001",
    reviewId: "r-admin-dashboard",
    round: 1,
    outcome: "rejected",
    age: 3000,
    note: "A diagramok túl kicsik, nem olvashatók.",
  },
]
type Config = {
  id: string
  kind: Review["kind"]
  status?: ReviewStatus
  issue: string
  session: string
  age: number
  title: string
  page: string
  labels: string[]
  recommended?: number
  question?: string
}
type ReviewCopy = {
  question: string
  tags: string[]
  descriptions: string[]
  summaries: string[]
  comment: string
  user?: string
}
const copy: Record<string, ReviewCopy> = {
  "r-price": {
    question:
      "Az új elrendezésben az ár a kártya alján, a Kosárba gomb mellett áll. Elfogadod?",
    tags: ["ár", "termékkártya"],
    descriptions: [
      "Az ár a gomb mellett marad a kártya alján.",
      "Az ár visszakerül a terméknév alá.",
    ],
    summaries: [
      "Az első tervben az ár a név alatt szerepelt.",
      "Az árat a gomb mellé helyeztük.",
    ],
    comment: "Nézd meg az ár és a gomb új helyét a kártyán.",
    user: "Az alsó elhelyezés könnyebben áttekinthető.",
  },
  "r-checkout1": {
    question:
      "A megvalósításból hiányzik az Ország mező. Javítsuk, vagy így megfelel?",
    tags: ["pénztár", "mezők"],
    descriptions: [
      "A hiányzó mező ellenére elfogadjuk az oldalt.",
      "Pótoljuk az Ország mezőt a pénztárban.",
    ],
    summaries: ["A tervet és a megvalósítást hasonlítjuk össze."],
    comment: "Nézd meg az Ország mezőt a terven és a megvalósításban.",
    user: "A külföldi címekhez szükségünk van erre a mezőre.",
  },
  "r-cart": {
    question:
      "A referencia ajándék sort és jobb oldali összesítőt mutat, a miénk nem. Kövessük?",
    tags: ["kosár", "referencia"],
    descriptions: [
      "A jelenlegi kosárelrendezés marad érvényben.",
      "Az ajándéksort és az oldalsó összesítőt is átvesszük.",
    ],
    summaries: ["A két kosár eltérő sorait és összesítőjét mutatjuk."],
    comment: "Nézd meg az ajándékot és az összesítő helyét a két kosárban.",
  },
  "r-carousel": {
    question: "Hová kerüljön a lapozó nyíl a termék-körhintán?",
    tags: ["körhinta", "navigáció"],
    descriptions: [
      "A nyilak a kártyasor szélein jelennek meg.",
      "A nyilak a cím mellett kapnak helyet.",
      "A nyilak helyett lapozó pontok jelennek meg.",
    ],
    summaries: [
      "Az első körben a sor alatti nyilat vizsgáltuk.",
      "Három új lapozási megoldást mutatunk.",
    ],
    comment: "Nézd meg a három lapozó elhelyezését a kártyasor körül.",
    user: "A cím melletti vezérlők tűnnek a legjobbnak.",
  },
  "r-audio": {
    question: "Hogyan jelezze a kártya, hogy hangfelvétel játszható le róla?",
    tags: ["hang", "kártya"],
    descriptions: [
      "A képen középre kerül a lejátszás gomb.",
      "A kép sarkában feliratos lejátszási jelzés látszik.",
    ],
    summaries: ["Két hangindítási jelzést hasonlítunk össze."],
    comment: "Nézd meg, melyik jelzés teszi felismerhetővé a hangfelvételt.",
  },
  "r-shipping-text": {
    question: "Elfogadod a szállítási díj új szövegét?",
    tags: ["szállítás", "szöveg"],
    descriptions: [
      "Az új díjtájékoztató kerül a pénztárba.",
      "A korábbi szállítási tájékoztató marad látható.",
    ],
    summaries: ["A szállítási díjról szóló szöveg új változatát mutatjuk."],
    comment: "Nézd meg, érthetőbb-e az új díjtájékoztató.",
  },
  "r-skeleton-video": {
    question: "Betöltéskor a helyőrző után ugrik a tartalom. Maradhat így?",
    tags: ["betöltés", "videó"],
    descriptions: [
      "A jelenlegi betöltési mozgás változatlanul marad.",
      "A helyőrző méretét a kész tartalomhoz igazítjuk.",
    ],
    summaries: ["A felvétel megmutatja a tartalom betöltés utáni ugrását."],
    comment: "Nézd meg a videóban a helyőrző cseréjének pillanatát.",
  },
  "r-admin-batch": {
    question: "Rendben vannak az admin oldalak mobilon és asztali szélességen?",
    tags: ["admin", "képcsoport"],
    descriptions: [],
    summaries: ["Tizenhárom admin oldalt mutatunk két képernyőszélességen."],
    comment: "Nézd át az admin képeket mindkét szélességen.",
  },
  "r-menu": {
    question: "Megfelel a kategória menü mobilon?",
    tags: ["menü", "mobil"],
    descriptions: [
      "A mobil kategórialista jelenlegi formája marad.",
      "Módosítjuk a mobil kategóriamenüt a visszajelzés alapján.",
    ],
    summaries: ["A mobil kategórialista és az alsó navigáció látható."],
    comment: "Nézd meg a kategóriasorokat és az alsó navigációt mobilon.",
  },
  "r-list-skeleton": {
    question: "Megfelel a terméklista helyőrzője betöltés közben?",
    tags: ["terméklista", "helyőrző"],
    descriptions: [
      "A bemutatott helyőrző alakja elfogadást kap.",
      "A terméklista helyőrzőjét átdolgozzuk.",
    ],
    summaries: [
      "A három négyzetes helyőrzőt a betöltött listával vetettük össze.",
    ],
    comment: "Nézd meg, hogyan tér el a helyőrző a betöltött kártyáktól.",
  },
  "r-checkout3": {
    question: "A szállítási módok lépése megfelel a tervnek?",
    tags: ["szállítási mód", "pénztár"],
    descriptions: [
      "A szállítási lépést a tervnek megfelelőnek fogadjuk el.",
      "A szállítási lépés további javítást kap.",
    ],
    summaries: [
      "Az első szállítási tervből hiányzott a díj.",
      "A következő tervben a szállítási díj is szerepelt.",
    ],
    comment: "Nézd meg a szállítási lépés tervét és megvalósítását.",
  },
  "r-admin-dashboard": {
    question: "Melyik elrendezés legyen az admin vezérlőpulton?",
    tags: ["vezérlőpult", "diagram"],
    descriptions: [
      "A számkártyák felül, a diagram alattuk jelenik meg.",
      "A diagram kerül felülre, a számkártyák pedig alá.",
    ],
    summaries: [
      "Az eredeti vezérlőpulton a diagramok túl kicsik voltak.",
      "A második körben nagyobb diagramokat javasoltunk.",
    ],
    comment: "Nézd meg a vezérlőpult számait és diagramjait.",
  },
  "r-price-size": {
    question: "Elfogadod a nagyobb árat a termékkártyán?",
    tags: ["árméret", "korábbi terv"],
    descriptions: [
      "A nagyobb méretű ár kerülne a termékkártyára.",
      "A korábbi méretű ár maradna a kártyán.",
    ],
    summaries: ["A korábbi javaslat az ár méretét változtatta meg."],
    comment: "Nézd meg az ár méretét a két termékkártyán.",
  },
  [ARRIVAL_REVIEW_ID]: {
    question: "A kosár jelvénye piros lett, hogy jobban látsszon. Elfogadod?",
    tags: ["fejléc", "jelvény"],
    descriptions: [
      "A kosár darabszáma piros jelvényt kap.",
      "A kosár jelvénye megtartja a türkiz színét.",
    ],
    summaries: ["A kosár jelvényének két színét mutatjuk meg."],
    comment: "Nézd meg, mennyire látható a kosár jelvénye a fejlécben.",
  },
  "r-cart-html": {
    question: "A mennyiség gombjai és az összesítő így működjenek?",
    tags: ["kosár", "mennyiség", "prototípus"],
    descriptions: [
      "A mennyiség gombjai és az összesítő a bemutatott módon működjenek.",
      "A mennyiség gombjait vagy az összesítő működését módosítjuk.",
    ],
    summaries: ["Kattintható kosarat küldtünk a mennyiségek kipróbálásához."],
    comment:
      "Próbáld ki, hogyan változik a végösszeg a plusz és a mínusz gombbal.",
  },
  "r-cart-layout-html": {
    question: "Hol legyen az összesítő a kosár oldalon?",
    tags: ["kosár", "elrendezés", "összesítő"],
    descriptions: [
      "Széles nézetben az összesítő külön oszlopba kerül a termékek jobb oldalán.",
      "Az összesítő a terméklista alatt jelenik meg.",
      "Az összesítő görgetés közben is látható a képernyő alján.",
    ],
    summaries: ["Három elrendezést küldtünk az összesítő elhelyezésére."],
    comment: "Hasonlítsd össze az összesítő helyét keskeny és széles nézetben.",
  },
  "r-cart-old-new-html": {
    question: "Elfogadod az új kosár oldalt?",
    tags: ["kosár", "összehasonlítás", "prototípus"],
    descriptions: [
      "Az új kosárban a mennyiség a terméksorban módosítható.",
      "A korábbi kosár marad, amely a mennyiséget csak megjeleníti.",
    ],
    summaries: ["Egymás mellé tettük a korábbi és az új kosarat."],
    comment: "Nézd meg, mennyivel több helyet foglalnak az új kosár műveletei.",
  },
}
function base(c: Config) {
  const details = copy[c.id]
  const history = decisionRows.filter((d) => d.reviewId === c.id).reverse()
  const rounds: Round[] = history.map((d, i) => ({
    n: d.round,
    at: minutesAgo(d.age + 60),
    summary: details.summaries[i],
    outcome: d.outcome,
    note: d.note,
  }))
  if ((c.status ?? "waiting-user") === "waiting-user")
    rounds.push({
      n: rounds.length + 1,
      at: minutesAgo(c.age),
      summary: details.summaries[rounds.length],
      outcome: undefined,
      note: undefined,
    })
  const comments: Review["comments"] = [
    {
      id: `c-${c.id}-1`,
      author: "agent",
      text: details.comment,
      at: minutesAgo(c.age),
    },
  ]
  if (details.user)
    comments.push({
      id: `c-${c.id}-2`,
      author: "user",
      text: details.user,
      at: minutesAgo(c.age),
    })
  return {
    id: c.id,
    title: c.title,
    question: details.question,
    issueKey: c.issue,
    sessionId: c.session,
    page: c.page,
    tags: details.tags,
    status: c.status ?? "waiting-user",
    createdAt: rounds[rounds.length - 1].at,
    rounds,
    options: c.labels.map((label, i): Option => ({
      id: String.fromCharCode(97 + i),
      label,
      description: details.descriptions[i],
      recommended: i === c.recommended,
    })),
    markers: [] as Marker[],
    comments,
    ...(history.length ? { decisionId: history[history.length - 1].id } : {}),
  }
}
function shot(
  id: string,
  side: string,
  page: SamplePage,
  variant: string,
  width: number,
  age: number,
  stale = false
): Shot {
  return buildShot({
    id: `${id}-${side}-${width}`,
    page,
    variant,
    width,
    capturedAt: minutesAgo(age + 5),
    commit: stale ? "9f8e7d6" : "a1b2c3d",
    stale,
    ...(stale ? { measuredWidth: 400 } : {}),
  })
}
function imageReview(
  c: Config & { sides: [string, SamplePage, string][]; widths: number[] }
): ImageReview {
  const b = base(c)
  const age = (Date.parse(SAMPLE_NOW) - Date.parse(b.createdAt)) / 60000
  return {
    ...b,
    kind: c.kind as ImageReview["kind"],
    sides: c.sides.map(([label, page, variant], i) => ({
      id: i === 0 ? "a" : "b",
      label,
      shots: c.widths.map((width) =>
        shot(
          c.id,
          i === 0 ? "a" : "b",
          page,
          variant,
          width,
          age,
          c.id === "r-checkout1" && i === 1 && width === 390
        )
      ),
    })),
  }
}
function marker(
  id: string,
  n: number,
  note: string,
  extra: Partial<Marker> = {}
): Marker {
  return {
    id: `m-${id}-${n}`,
    n,
    author: "agent",
    x: 0,
    y: 0,
    w: 0,
    h: 0,
    note,
    ...extra,
  }
}
const cartSummary = {
  selector: "#summary",
  text: "Összesen 17 970 Ft Tovább a pénztárhoz",
}

function cartMark(
  id: string,
  n: number,
  note: string,
  target: Pick<Marker, "sideId" | "optionId" | "anchor" | "color">
): Marker {
  return marker(id, n, note, { width: 1280, w: 1, h: 1, ...target })
}

function buildPrice(): Review {
  const price = imageReview({
    id: "r-price",
    kind: "before-after",
    issue: "SHOP-101",
    session: "s-w27",
    age: 42,
    title: "Termékkártya: az ár helye",
    page: "Termékkártya",
    question:
      "Az új elrendezésben az ár a kártya alján, a Kosárba gomb mellett áll. Elfogadod?",
    labels: ["Elfogadom az újat", "Maradjon a régi"],
    recommended: 0,
    sides: [
      ["Előtte", "product-grid", "price-top"],
      ["Utána", "product-grid", "price-bottom"],
    ],
    widths: [320, 390, 768, 1280, 1440],
  })
  price.markers = [
    marker(price.id, 1, "Az ár a név alól a kártya aljára került.", {
      sideId: "b",
      width: 390,
      ...renderSampleScreen({
        page: "product-grid",
        variant: "price-bottom",
        width: 390,
      }).regions["price"],
    }),
    marker(
      price.id,
      2,
      "A kártya alján megszűnt az üres sáv, itt van a Kosárba gomb.",
      {
        sideId: "b",
        width: 390,
        ...renderSampleScreen({
          page: "product-grid",
          variant: "price-bottom",
          width: 390,
        }).regions["card-bottom"],
      }
    ),
  ]
  return price
}

function buildCheckout(): Review {
  const checkout = imageReview({
    id: "r-checkout1",
    kind: "spec-vs-result",
    issue: "SHOP-102",
    session: "s-w22",
    age: 70,
    title: "Pénztár 1. lépés: terv és megvalósítás",
    page: "Pénztár",
    labels: ["Megfelel a tervnek", "Javítani kell"],
    recommended: 1,
    sides: [
      ["Terv", "checkout-contact", "with-country"],
      ["Megvalósítás", "checkout-contact", "without-country"],
    ],
    widths: [390, 1440],
  })
  checkout.markers = [
    marker(checkout.id, 1, "A megvalósításból hiányzik az Ország mező.", {
      sideId: "a",
      width: 1440,
      ...renderSampleScreen({
        page: "checkout-contact",
        variant: "with-country",
        width: 1440,
      }).regions["country-field"],
    }),
  ]
  return checkout
}

function buildCart(): Review {
  const cart = imageReview({
    id: "r-cart",
    kind: "reference-vs-ours",
    issue: "SHOP-102",
    session: "s-coord",
    age: 180,
    title: "Kosár oldal: a referencia és a miénk",
    page: "Kosár",
    labels: ["Maradhat így", "Kövessük a referenciát"],
    sides: [
      ["Referencia", "cart", "reference"],
      ["A miénk", "cart", "ours"],
    ],
    widths: [1440],
  })
  return cart
}

function buildCarousel(): Review {
  const carouselBase = base({
    id: "r-carousel",
    kind: "variants",
    issue: "SHOP-101",
    session: "s-w27",
    age: 15,
    title: "Lapozó nyíl a termék-körhintán",
    page: "Termék-körhinta",
    labels: [
      "Nyilak a kártyasor két szélén",
      "Nyilak a cím sorában",
      "Pontok a sor alatt",
    ],
    recommended: 1,
  })
  const carousel: Review = {
    ...carouselBase,
    kind: "variants",
    markers: [
      marker(carouselBase.id, 1, "Nézd meg a két lapozónyilat a cím sorában.", {
        color: "red",
        optionId: "b",
        x: 1202 / 1280,
        y: 68 / 430,
        w: 70 / 1280,
        h: 32 / 430,
      }),
    ],
    current: shot("r-carousel", "current", "carousel", "current", 1280, 15),
    options: carouselBase.options.map((o, i) => ({
      ...o,
      shot: shot(
        "r-carousel",
        o.id,
        "carousel",
        ["arrows-edge", "arrows-header", "dots"][i],
        1280,
        15
      ),
    })),
  }
  return carousel
}

function buildAudio(): Review {
  const audioBase = base({
    id: "r-audio",
    kind: "variants",
    issue: "SHOP-103",
    session: "s-w30",
    age: 120,
    title: "Hangfelvétel kártya: hogyan jelezze, hogy lejátszható",
    page: "Hangfelvétel",
    labels: ["Lejátszás gomb a képen", "Lejátszás címke a sarokban"],
    recommended: 0,
  })
  const audio: Review = {
    ...audioBase,
    kind: "variants",
    current: shot("r-audio", "current", "audio-card", "current", 390, 120),
    options: audioBase.options.map((o, i) => ({
      ...o,
      shot: shot(
        "r-audio",
        o.id,
        "audio-card",
        ["play-overlay", "play-chip"][i],
        390,
        120
      ),
    })),
  }
  return audio
}

function buildText(): Review {
  const text: Review = {
    ...base({
      id: "r-shipping-text",
      kind: "text",
      issue: "SHOP-105",
      session: "s-coord",
      age: 25,
      title: "Szállítási díj szövege a pénztárban",
      page: "Szállítási díj",
      labels: ["Elfogadom a javasolt szöveget", "Maradjon a jelenlegi"],
      recommended: 0,
    }),
    kind: "text",
    before: {
      label: "Jelenlegi szöveg",
      text: "A szállítás díja a rendelés értékétől függ. A pontos összeget a pénztárban látod. Egyes termékek külön díjjal érkeznek.",
    },
    after: {
      label: "Javasolt szöveg",
      text: "A kézbesítés díja a kosár értékétől függ. A végleges összeget a fizetés előtt látod. Bizonyos összeg felett ingyen szállítunk.",
    },
  }
  const quote = "ingyen szállítunk"
  const after = sideText(wordDiff(text.before.text, text.after.text), "after")
  const start = after.indexOf(quote)
  text.markers = [
    marker(
      text.id,
      1,
      "Figyeld meg az ingyenes szállításra vonatkozó ígéretet.",
      {
        passage: { side: "after", start, end: start + quote.length, quote },
      }
    ),
  ]
  return text
}

function buildVideo(): Review {
  const video: Review = {
    ...base({
      id: "r-skeleton-video",
      kind: "video",
      issue: "SHOP-103",
      session: "s-w30",
      age: 50,
      title: "Profil oldal: betöltés közbeni ugrás",
      page: "Profil oldal",
      labels: ["Rendben van így", "Javítani kell"],
      recommended: 1,
    }),
    kind: "video",
    src: clip,
    duration: 8,
    markers: [
      marker(
        "r-skeleton-video",
        1,
        "A három szürke kocka nem követi a kártyák alakját.",
        { time: 2.5 }
      ),
      marker(
        "r-skeleton-video",
        2,
        "Itt ugrik a tartalom: a kártya magasabb lesz, mint a helyőrző.",
        { time: 3 }
      ),
    ],
  }
  return video
}

function buildBatch(): Review {
  const batch: Review = {
    ...base({
      id: "r-admin-batch",
      kind: "batch",
      issue: "SHOP-104",
      session: "s-w22",
      age: 300,
      title: "Admin oldalak: 13 oldal két szélességben",
      page: "Admin oldalak",
      labels: [],
    }),
    kind: "batch",
    frames: ADMIN_PAGES.flatMap((p, i) =>
      [390, 1440].map((width) => ({
        id: `f-${p.id}-${width}`,
        page: p.name,
        shot: shot("r-admin-batch", p.id, "admin", p.id, width, 300),
        ...(i < 2 ? { verdict: "ok" as const } : {}),
      }))
    ),
  }
  const firstFrame = batch.frames[0]
  batch.markers = [
    marker(
      batch.id,
      1,
      "Nézd meg a heti oszlopdiagramot a mobil vezérlőpulton.",
      {
        frameId: firstFrame.id,
        x: 20 / 390,
        y: 195 / 470,
        w: 350 / 390,
        h: 250 / 470,
      }
    ),
  ]
  return batch
}

function buildMenu(): Review {
  const menu = imageReview({
    id: "r-menu",
    kind: "single",
    issue: "SHOP-101",
    session: "s-w27",
    age: 8,
    title: "Kategória menü mobilon",
    page: "Kategória menü",
    labels: ["Rendben", "Változtatás kell"],
    sides: [["Mostani állapot", "category-menu", "default"]],
    widths: [390],
  })
  menu.markers = [
    marker(
      menu.id,
      1,
      "A kategóriák egy oszlopban, teljes szélességű sorokban állnak.",
      {
        sideId: "a",
        width: 390,
        ...renderSampleScreen({
          page: "category-menu",
          variant: "default",
          width: 390,
        }).regions["category-list"],
      }
    ),
    marker(menu.id, 2, "Az alsó sáv rögzített, a lista mögötte gördül.", {
      sideId: "a",
      width: 390,
      ...renderSampleScreen({
        page: "category-menu",
        variant: "default",
        width: 390,
      }).regions["bottom-nav"],
    }),
  ]
  return menu
}

function buildSkeleton(): Review {
  const skeleton = imageReview({
    id: "r-list-skeleton",
    kind: "before-after",
    status: "waiting-agent",
    issue: "SHOP-103",
    session: "s-w30",
    age: 420,
    title: "Terméklista: helyőrző betöltés közben",
    page: "Terméklista",
    labels: ["Rendben van így", "Változtatás kell"],
    sides: [
      ["Helyőrző", "product-list", "skeleton"],
      ["Betöltve", "product-list", "loaded"],
    ],
    widths: [390, 1280],
  })
  return skeleton
}

function buildCheckout3(): Review {
  const checkout3 = imageReview({
    id: "r-checkout3",
    kind: "spec-vs-result",
    status: "decided",
    issue: "SHOP-102",
    session: "s-w22",
    age: 1560,
    title: "Pénztár 3. lépés: szállítási módok",
    page: "Szállítási módok",
    labels: ["Megfelel a tervnek", "Javítani kell"],
    sides: [
      ["Terv", "checkout-shipping", "spec"],
      ["Megvalósítás", "checkout-shipping", "result"],
    ],
    widths: [1440],
  })
  return checkout3
}

function buildAdmin(): Review {
  const adminBase = base({
    id: "r-admin-dashboard",
    kind: "variants",
    status: "decided",
    issue: "SHOP-104",
    session: "s-w22",
    age: 1620,
    title: "Admin vezérlőpult: diagramok elrendezése",
    page: "Vezérlőpult",
    labels: ["Kártyák felül, diagram alul", "Diagram felül, kártyák alul"],
    recommended: 0,
  })
  const admin: Review = {
    ...adminBase,
    kind: "variants",
    options: adminBase.options.map((o, i) => ({
      ...o,
      shot: shot(
        "r-admin-dashboard",
        o.id,
        "admin",
        i ? "analytics-revenue" : "dashboard",
        1440,
        1620
      ),
    })),
  }
  return admin
}

function buildSize(): Review {
  const size = imageReview({
    id: "r-price-size",
    kind: "before-after",
    status: "superseded",
    issue: "SHOP-101",
    session: "s-w27",
    age: 2940,
    title: "Termékkártya: az ár mérete",
    page: "Termékkártya",
    labels: ["Elfogadom az újat", "Maradjon a régi"],
    sides: [
      ["Előtte", "product-grid", "price-top"],
      ["Utána", "product-grid", "price-bottom"],
    ],
    widths: [390],
  })
  return size
}

function buildCartHtml(): HtmlReview {
  const cart = base({
    id: "r-cart-html",
    kind: "html",
    issue: "SHOP-102",
    session: "s-w27",
    age: 12,
    title: "Kosár oldal: kattintható prototípus",
    page: "Kosár",
    labels: ["Rendben van így", "Változtatni kell"],
    recommended: 0,
  })
  return {
    ...cart,
    kind: "html",
    markers: [
      cartMark(
        cart.id,
        1,
        "Figyeld meg, hogyan változik a végösszeg a mennyiség módosításakor.",
        {
          sideId: "a",
          color: "purple",
          anchor: cartSummary,
        }
      ),
      cartMark(
        cart.id,
        2,
        "Nézd meg, hol van a pénztárhoz vezető gomb az összesítőben.",
        {
          sideId: "a",
          anchor: { selector: "#checkout", text: "Tovább a pénztárhoz" },
        }
      ),
    ],
    panes: [
      {
        id: "a",
        label: "Új kosár oldal",
        bundle: sampleBundle({
          id: `${cart.id}-a`,
          flavor: "prototype",
          layout: "summary-right",
        }),
      },
    ],
  }
}

function buildCartLayoutHtml(): Review {
  const cart = base({
    id: "r-cart-layout-html",
    kind: "variants",
    issue: "SHOP-102",
    session: "s-w22",
    age: 21,
    title: "Kosár oldal: hol legyen az összesítő",
    page: "Kosár",
    labels: [
      "Összesítő jobb oldalt",
      "Összesítő a sorok alatt",
      "Összesítő rögzített sávban",
    ],
    recommended: 0,
  })
  const layouts = ["summary-right", "summary-below", "summary-sticky"] as const
  return {
    ...cart,
    kind: "variants",
    markers: [
      cartMark(
        cart.id,
        1,
        "Nézd meg az összesítő helyét a terméklista jobb oldalán.",
        {
          optionId: "a",
          anchor: cartSummary,
        }
      ),
    ],
    options: cart.options.map((option, index) => ({
      ...option,
      bundle: sampleBundle({
        id: `${cart.id}-${option.id}`,
        flavor: "mockup",
        layout: layouts[index],
      }),
    })),
  }
}

function buildCartOldNewHtml(): HtmlReview {
  const cart = base({
    id: "r-cart-old-new-html",
    kind: "html",
    issue: "SHOP-102",
    session: "s-coord",
    age: 33,
    title: "Kosár oldal: régi és új",
    page: "Kosár",
    labels: ["Elfogadom az újat", "Maradjon a régi"],
    recommended: 0,
  })
  return {
    ...cart,
    kind: "html",
    markers: [
      cartMark(
        cart.id,
        1,
        "Hasonlítsd össze az új kosár összesítőjét a régivel.",
        {
          sideId: "b",
          anchor: cartSummary,
        }
      ),
    ],
    panes: [
      {
        id: "a",
        label: "Régi",
        bundle: sampleBundle({
          id: `${cart.id}-a`,
          flavor: "prototype",
          layout: "old",
        }),
      },
      {
        id: "b",
        label: "Új",
        bundle: sampleBundle({
          id: `${cart.id}-b`,
          flavor: "prototype",
          layout: "summary-right",
        }),
      },
    ],
  }
}

function makeReviews(): Review[] {
  return [
    buildPrice(),
    buildCheckout(),
    buildCart(),
    buildCarousel(),
    buildAudio(),
    buildText(),
    buildVideo(),
    buildBatch(),
    buildMenu(),
    buildSkeleton(),
    buildCheckout3(),
    buildAdmin(),
    buildSize(),
    buildCartHtml(),
    buildCartLayoutHtml(),
    buildCartOldNewHtml(),
  ]
}
export function arrivalReview(): Review {
  return imageReview({
    id: ARRIVAL_REVIEW_ID,
    kind: "before-after",
    issue: "SHOP-101",
    session: "s-w27",
    age: 0,
    title: "Kosár ikon jelvénye a fejlécben",
    page: "Fejléc",
    labels: ["Elfogadom", "Maradjon a régi"],
    recommended: 0,
    sides: [
      ["Előtte", "header", "badge-teal"],
      ["Utána", "header", "badge-red"],
    ],
    widths: [390, 1440],
  })
}
function submissionPicture(
  page: SamplePage,
  variant: string,
  x: number,
  y: number,
  w: number,
  h: number
) {
  const width = 390
  const picture = renderSampleScreen({ page, variant, width })
  return {
    src: svgToDataUrl(picture.svg),
    width,
    height: picture.height,
    x,
    y,
    w,
    h,
  }
}

function sampleSubmissions(): Submission[] {
  return [
    {
      id: "submission-cart",
      pageUrl: "https://shop.example/kosar",
      pageTitle: "Kosár",
      sentAt: minutesAgo(25),
      marks: [
        {
          picture: submissionPicture("cart", "ours", 0.69, 0.275, 0.19, 0.07),
          note: "A termék ára nehezen olvasható.",
        },
      ],
    },
    {
      id: "submission-checkout",
      pageUrl: "https://shop.example/penztar",
      pageTitle: "Pénztár",
      sentAt: minutesAgo(60),
      marks: [
        {
          picture: submissionPicture(
            "checkout-contact",
            "with-country",
            0.05,
            0.238,
            0.9,
            0.12
          ),
          note: "Az e-mail mező címkéje túl közel van a mezőhöz.",
        },
        {
          picture: submissionPicture(
            "checkout-shipping",
            "result",
            0.69,
            0.465,
            0.175,
            0.09
          ),
          note: "A szállítási díj nem elég feltűnő.",
        },
      ],
    },
    assignedSubmission(),
  ]
}

function assignedSubmission(): Submission {
  return {
    id: "submission-products",
    pageUrl: "https://shop.example/termekek",
    pageTitle: "Termékek",
    sentAt: minutesAgo(120),
    sessionId: sessions[0].id,
    issueKey: issues[0].key,
    marks: [
      {
        picture: submissionPicture(
          "product-grid",
          "price-bottom",
          0.065,
          0.268,
          0.18,
          0.031
        ),
        note: "A termékkártyán túl kicsi az ár.",
      },
    ],
  }
}

export function initialDeskState(): DeskState {
  const reviews = makeReviews()
  const decisions: Decision[] = decisionRows.map((d) => {
    const r = reviews.find((review) => review.id === d.reviewId)
    if (!r) throw new Error("Missing review")
    return {
      id: d.id,
      reviewId: r.id,
      reviewTitle: r.title,
      issueKey: r.issueKey,
      sessionId: r.sessionId,
      outcome: d.outcome,
      ...(d.optionId ? { optionId: d.optionId } : {}),
      optionLabel:
        r.options.find((o) => o.id === d.optionId)?.label ?? "Egyik sem",
      note: d.note,
      at: minutesAgo(d.age),
    }
  })
  return {
    reviews,
    decisions,
    submissions: sampleSubmissions(),
    sessions: sessions.map((s) => ({ ...s })),
    issues: issues.map((i) => ({ ...i })),
    screen: { name: "inbox" },
    now: SAMPLE_NOW,
  }
}
