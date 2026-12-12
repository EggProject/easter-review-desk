import { expect, it } from "vitest"
import { bundleDocument } from "./html-view"
import { sideText } from "./mark-view"
import { wordDiff } from "./review-logic"
import { arrivalReview, initialDeskState, SAMPLE_NOW } from "./sample-data"
import {
  renderSampleScreen,
  svgToDataUrl,
  type SamplePage,
} from "./sample-screens"
import type { Review, Shot } from "./types"
const state = initialDeskState()
const reviews = [...state.reviews, arrivalReview()]
const bundles = reviews.flatMap((review) => [
  ...(review.kind === "html" ? review.panes.map((pane) => pane.bundle) : []),
  ...review.options.flatMap((option) => (option.bundle ? [option.bundle] : [])),
])
function shots(review: Review): Shot[] {
  if ("sides" in review) return review.sides.flatMap((side) => side.shots)
  if (review.kind === "batch") return review.frames.map((frame) => frame.shot)
  if (review.kind === "variants")
    return [
      ...(review.current ? [review.current] : []),
      ...review.options.flatMap((option) => (option.shot ? [option.shot] : [])),
    ]
  return []
}
function unique(values: string[]) {
  expect(new Set(values).size).toBe(values.length)
}
it("contains sixteen reviews", () => {
  expect(state.reviews).toHaveLength(16)
})
it("contains twelve reviews waiting for the user", () => {
  expect(state.reviews.filter((r) => r.status === "waiting-user")).toHaveLength(
    12
  )
})
it("contains eight decisions", () => {
  expect(state.decisions).toHaveLength(8)
})
it("contains all nine review kinds", () => {
  expect(new Set(state.reviews.map((r) => r.kind)).size).toBe(9)
})
it("connects each decision to a review", () => {
  expect(
    state.decisions.every((d) => state.reviews.some((r) => r.id === d.reviewId))
  ).toBe(true)
})
it("connects every review and decision to an issue and session", () => {
  for (const item of [...state.reviews, ...state.decisions]) {
    expect(state.issues.some((i) => i.key === item.issueKey)).toBe(true)
    expect(state.sessions.some((s) => s.id === item.sessionId)).toBe(true)
  }
})
it("provides twenty six batch frames and four verdicts", () => {
  const batch = state.reviews.find((r) => r.kind === "batch")
  expect(batch?.kind).toBe("batch")
  if (batch?.kind === "batch") {
    expect(batch.frames).toHaveLength(26)
    expect(batch.frames.filter((f) => f.verdict)).toHaveLength(4)
  }
})
it("dates each review from its last round", () => {
  for (const review of reviews)
    expect(review.createdAt).toBe(review.rounds.at(-1)?.at)
})
it("leaves the last waiting round without an outcome", () => {
  for (const review of reviews.filter((r) => r.status === "waiting-user"))
    expect(review.rounds.at(-1)?.outcome).toBeUndefined()
})
it("assigns unique shot ids", () => {
  unique(reviews.flatMap(shots).map((shot) => shot.id))
})
it("every picture review has a picture on each side", () => {
  for (const review of reviews) {
    if (!("sides" in review)) continue
    expect(review.sides.length, review.id).toBeGreaterThan(0)
    for (const side of review.sides)
      expect(side.shots.length, `${review.id}/${side.id}`).toBeGreaterThan(0)
  }
})
it("compares the shipping plan with the result in the checkout review", () => {
  const review = reviews.find((r) => r.id === "r-checkout3")
  if (review?.kind !== "spec-vs-result")
    throw new Error("Missing shipping review")
  expect(review.sides.map((side) => side.shots[0].src)).toEqual(
    ["spec", "result"].map((variant) =>
      svgToDataUrl(
        renderSampleScreen({ page: "checkout-shipping", variant, width: 1440 })
          .svg
      )
    )
  )
})
it("provides an entry file for every HTML bundle", () => {
  for (const bundle of bundles)
    expect(Object.hasOwn(bundle.files, bundle.entry)).toBe(true)
})
it("assigns unique HTML bundle ids", () => {
  unique(bundles.map((bundle) => bundle.id))
})
it("inlines stylesheets and scripts in every sample HTML bundle", () => {
  for (const bundle of bundles) {
    const document = bundleDocument(bundle)
    expect(document).not.toContain('<link rel="stylesheet"')
    expect(document).not.toContain("<script src=")
  }
})
it("uses distinct questions", () => {
  unique(reviews.map((r) => r.question))
})
it("uses distinct round summaries", () => {
  unique(reviews.flatMap((r) => r.rounds.map((round) => round.summary)))
})
it("uses distinct option descriptions", () => {
  unique(reviews.flatMap((r) => r.options.map((option) => option.description)))
})
it("uses distinct first comments", () => {
  unique(reviews.map((r) => r.comments[0].text))
})
it("places image markers on their matching regions", () => {
  const cases: [string, SamplePage, string, number, string[]][] = [
    ["r-price", "product-grid", "price-bottom", 390, ["price", "card-bottom"]],
    [
      "r-checkout1",
      "checkout-contact",
      "with-country",
      1440,
      ["country-field"],
    ],
    [
      "r-menu",
      "category-menu",
      "default",
      390,
      ["category-list", "bottom-nav"],
    ],
  ]
  for (const [id, page, variant, width, names] of cases) {
    const review = reviews.find((r) => r.id === id)
    const regions = renderSampleScreen({ page, variant, width }).regions
    names.forEach((name, i) => {
      expect(review?.markers[i]).toMatchObject(regions[name])
    })
  }
})
it("marks the checkout shot stale with its measured width", () => {
  const review = reviews.find((r) => r.id === "r-checkout1")
  if (review && "sides" in review)
    expect(review.sides[1].shots.find((s) => s.width === 390)).toMatchObject({
      measuredWidth: 400,
      stale: true,
    })
  else throw new Error("Missing checkout")
})
it("uses the same cart element IDs in every layout", () => {
  for (const bundle of bundles) {
    const ids = [...bundle.files["index.html"].matchAll(/\bid="([^"]+)"/g)].map(
      (match) => match[1]
    )
    expect(ids).toEqual([
      "row-mug",
      "row-apron",
      "row-board",
      "summary",
      "checkout",
    ])
  }
})
it("resolves each HTML anchor to its element and text in the matching bundle", () => {
  for (const review of reviews) {
    for (const { anchor, optionId, sideId } of review.markers) {
      if (!anchor) continue
      expect(anchor.selector, review.id).toMatch(/^#/)
      const bundle =
        review.kind === "html"
          ? review.panes.find((pane) => pane.id === sideId)?.bundle
          : review.options.find((option) => option.id === optionId)?.bundle
      const html = bundle?.files["index.html"]
      const id = anchor.selector.slice(1)
      expect(html, review.id).toContain(`id="${id}"`)
      const tags = html?.matchAll(/<([a-z]+)\b[^>]*\bid="([^"]+)"[^>]*>/g)
      const tag = [...(tags ?? [])].find((match) => match[2] === id)
      const content =
        tag &&
        html?.slice(tag.index + tag[0].length).split(`</${tag[1]}>`, 1)[0]
      expect(
        content
          ?.replace(/<[^>]*>/g, "")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 200)
      ).toBe(anchor.text)
    }
  }
})
it("matches each passage quote to its displayed side's text", () => {
  for (const review of reviews) {
    for (const { passage } of review.markers) {
      if (!passage) continue
      if (review.kind !== "text")
        throw new Error("Passage outside a text review")
      const parts = wordDiff(review.before.text, review.after.text)
      const text = sideText(parts, passage.side)
      expect(passage.quote, review.id).toBe(
        text.slice(passage.start, passage.end)
      )
    }
  }
})
it("resolves every marker frame ID to a frame in its review", () => {
  for (const review of reviews) {
    for (const { frameId } of review.markers) {
      if (frameId === undefined) continue
      expect(
        review.kind === "batch" &&
          review.frames.some((frame) => frame.id === frameId),
        review.id
      ).toBe(true)
    }
  }
})
it("resolves every marker option ID to an option in its review", () => {
  for (const review of reviews) {
    for (const { optionId } of review.markers) {
      if (optionId === undefined) continue
      expect(
        review.options.some((option) => option.id === optionId),
        review.id
      ).toBe(true)
    }
  }
})
it("anchors every mark of an HTML page to an element", () => {
  for (const review of reviews) {
    const htmlOptions = review.options
      .filter((option) => option.bundle)
      .map((option) => option.id)
    for (const marker of review.markers) {
      const onPage =
        review.kind === "html" ||
        (marker.optionId !== undefined && htmlOptions.includes(marker.optionId))
      if (onPage)
        expect(marker.anchor, `${review.id} ${marker.id}`).toBeDefined()
    }
  }
})
it("keeps all marker rectangle edges within the unit box", () => {
  for (const review of reviews) {
    for (const { id, x, y, w, h } of review.markers) {
      for (const edge of [x, y, x + w, y + h]) {
        expect(edge, id).toBeGreaterThanOrEqual(0)
        expect(edge, id).toBeLessThanOrEqual(1)
      }
    }
  }
})
it("keeps the arrival separate and dates it at the sample time", () => {
  const arrival = arrivalReview()
  expect(state.reviews.some((r) => r.id === arrival.id)).toBe(false)
  expect(Date.parse(arrival.createdAt)).toBe(Date.parse(SAMPLE_NOW))
})

it("provides distinct dated submissions with valid assignments and visible marks", () => {
  const items = state.submissions
  unique(items.map((item) => item.id))
  expect(items).toHaveLength(3)
  expect(
    items
      .filter((item) => !item.sessionId && !item.issueKey)
      .map((item) => item.marks.length)
      .sort()
  ).toEqual([1, 2])
  expect(items.filter((item) => item.sessionId && item.issueKey)).toHaveLength(
    1
  )
  for (const item of items) {
    expect(Date.parse(item.sentAt)).toBeLessThan(Date.parse(state.now))
    if (item.sessionId)
      expect(
        state.sessions.some((session) => session.id === item.sessionId)
      ).toBe(true)
    if (item.issueKey)
      expect(state.issues.some((issue) => issue.key === item.issueKey)).toBe(
        true
      )
    expect(item.pageUrl).toMatch(/^https:\/\/shop\.example\//)
    expect(item.marks.length).toBeGreaterThan(0)
    for (const { picture, note } of item.marks) {
      expect(note.length).toBeGreaterThan(0)
      expect(picture.src).toMatch(/^data:image\/svg\+xml/)
      expect(picture.w).toBeGreaterThan(0)
      expect(picture.h).toBeGreaterThan(0)
      expect(picture.x + picture.w).toBeLessThanOrEqual(1)
      expect(picture.y + picture.h).toBeLessThanOrEqual(1)
    }
  }
})

it("pins the submission pictures and measured mark boxes", () => {
  // These values were measured on the sample pages rendered in a browser so each
  // outline sits on the element its note refers to. Pin them so changes to the
  // sample pages or the measurements are noticed.
  const cases: [string, SamplePage, string, number, number, number, number][] =
    [
      [
        "A termék ára nehezen olvasható.",
        "cart",
        "ours",
        0.69,
        0.275,
        0.19,
        0.07,
      ],
      [
        "Az e-mail mező címkéje túl közel van a mezőhöz.",
        "checkout-contact",
        "with-country",
        0.05,
        0.238,
        0.9,
        0.12,
      ],
      [
        "A szállítási díj nem elég feltűnő.",
        "checkout-shipping",
        "result",
        0.69,
        0.465,
        0.175,
        0.09,
      ],
      [
        "A termékkártyán túl kicsi az ár.",
        "product-grid",
        "price-bottom",
        0.065,
        0.268,
        0.18,
        0.031,
      ],
    ]
  const marks = state.submissions.flatMap((item) => item.marks)
  expect(marks).toHaveLength(cases.length)
  for (const [note, page, variant, x, y, w, h] of cases) {
    const picture = marks.find((mark) => mark.note === note)?.picture
    const screen = renderSampleScreen({ page, variant, width: 390 })
    expect(picture).toMatchObject({
      src: svgToDataUrl(screen.svg),
      width: 390,
      height: screen.height,
      x,
      y,
      w,
      h,
    })
  }
})
