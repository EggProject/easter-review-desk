import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { HtmlLocator, HtmlPlay, HtmlScene } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import type { Submission } from "@easter-review-desk/domain-schemas/submission"
import { defaultMarkColor } from "@easter-review-desk/review-state/lib/mark-colors"
import {
  SubmissionCard,
  SubmissionCardEvents
} from "../src/submission-card.ts"
import type {
  SubmissionCardLabels,
  SubmissionCardProps
} from "../src/submission-card.ts"

const picture = {
  src: "data:image/png;base64,AA==",
  width: 390,
  height: 844,
  x: 0.125,
  y: 0.25,
  w: 0.375,
  h: 0.5
}

const secondPicture = {
  src: "data:image/png;base64,AQ==",
  width: 390,
  height: 844,
  x: 0.5,
  y: 0.5,
  w: 0.25,
  h: 0.25
}

const firstMark = {
  picture,
  note: "A termék ára nehezen olvasható."
}

const secondMark = {
  picture: secondPicture,
  note: "A kosár gomb nem látszik.",
  color: "red" as const
}

const submission: Submission = {
  id: "sub-1",
  pageUrl: "https://shop.example/kosar",
  pageTitle: "Kosár",
  sentAt: "2026-01-01T00:00:00.000Z",
  marks: [firstMark, secondMark]
}

const labelsHu: SubmissionCardLabels = {
  sent: "Beküldve: 25 perce",
  assign: "Hozzárendelés",
  assignPage: "Hozzárendelés: Kosár",
  images: ["Kosár, 1. jelölés képe", "Kosár, 2. jelölés képe"]
}

const labelsEn: SubmissionCardLabels = {
  sent: "Sent 25 minutes ago",
  assign: "Assign",
  assignPage: "Assign: Kosár",
  images: ["Kosár, image 1 of the marks", "Kosár, image 2 of the marks"]
}

const unassignedProps = (
  overrides: {
    readonly submission?: Submission
    readonly labels?: SubmissionCardLabels
  } = {}
): SubmissionCardProps => ({
  submission: overrides.submission ?? submission,
  labels: overrides.labels ?? labelsHu
})

const classTokens = (value: string | undefined) =>
  (value ?? "").split(/\s+/).filter((token) => token !== "")

describe("SubmissionCard", () => {
  it.effect("renders multiple marks with their images, frames, notes and the assign action in a scene", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(SubmissionCard, unassignedProps())
      const card = Locator.attr("data-slot", "card")
      const title = Locator.attr("data-slot", "card-title")
      const assign = HtmlLocator.role("button", {
        name: labelsHu.assignPage
      })

      scene
        .expect(card).toExist()
        .expect(card).toHaveAttribute("data-size", "default")
        .expect(Locator.attr("data-slot", "card-header")).toExist()
        .expect(title).toHaveText("Kosár")
        .expect(Locator.attr("data-slot", "card-description")).toHaveCount(2)
        .expect(Locator.text("https://shop.example/kosar")).toExist()
        .expect(Locator.text(labelsHu.sent)).toExist()
        .expect(Locator.attr("data-slot", "card-content")).toExist()
        .expect(Locator.tag("figure")).toHaveCount(2)
        .expect(Locator.tag("figcaption")).toHaveCount(2)
        .expect(Locator.text("A termék ára nehezen olvasható.")).toExist()
        .expect(Locator.text("A kosár gomb nem látszik.")).toExist()
        .expect(HtmlLocator.role("img", { name: labelsHu.images[0] ?? "" }))
        .toExist()
        .expect(HtmlLocator.role("img", { name: labelsHu.images[1] ?? "" }))
        .toExist()
        .expect(Locator.attr("data-slot", "badge")).toBeAbsent()
        .expect(assign).toBeEnabled()
        .expect(assign).toHaveAttributes({
          type: "button",
          "aria-haspopup": "dialog",
          "aria-label": labelsHu.assignPage,
          class: "review-desk-button",
          "data-variant": "default",
          "data-slot": "button"
        })
        .expect(assign).toHaveText(labelsHu.assign)
    }))

  it.effect("keeps the original image sources, natural dimensions, alt text, frame geometry and mark colour", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        SubmissionCard,
        unassignedProps({
          submission: { ...submission, marks: [firstMark] }
        })
      )
      const image = Locator.tag("img")
      const frame = Locator.className(
        "review-desk-submission-card-outline"
      )

      yield* play.expect(image).toHaveAttributes({
        src: picture.src,
        width: "390",
        height: "844",
        alt: labelsHu.images[0] ?? ""
      })
      yield* play.expect(frame).toHaveAttributes({
        "aria-hidden": "true",
        class: "review-desk-submission-card-outline"
      })
      yield* play.expect(frame).toHaveStyle({
        left: "12.5%",
        top: "25%",
        width: "37.5%",
        height: "50%"
      })
      const attrs = play.root.get(frame).attrs
      expect(attrs?.style).toContain(`var(--mark-${defaultMarkColor})`)

      const cardAttrs = play.root.get(Locator.attr("data-slot", "card")).attrs
      const tokens = classTokens(cardAttrs?.class)
      expect(tokens).toEqual(
        expect.arrayContaining([
          "review-desk-card",
          "review-desk-submission-card",
          "review-desk-submission-card-single"
        ])
      )
      expect(tokens).not.toContain("review-desk-submission-card-multiple")
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("uses the multiple-mark sizing class and keeps the default frame colour from the configuration", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(SubmissionCard, unassignedProps())
      const cardAttrs = play.root.get(Locator.attr("data-slot", "card")).attrs
      const tokens = classTokens(cardAttrs?.class)
      expect(tokens).toEqual(
        expect.arrayContaining([
          "review-desk-submission-card",
          "review-desk-submission-card-multiple"
        ])
      )
      expect(tokens).not.toContain("review-desk-submission-card-single")
      yield* play.expect(Locator.tag("figure")).toHaveCount(2)
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("reports the submission id when the assign button is pressed and updates its labels live", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(SubmissionCard, unassignedProps())
      const assign = HtmlLocator.role("button", {
        name: labelsHu.assignPage
      })

      yield* play.click(assign)
      expect(play.root.emitted).toStrictEqual([
        SubmissionCardEvents.RequestedAssign({ submissionId: "sub-1" })
      ])

      play.root.setProps(unassignedProps({ labels: labelsEn }))
      yield* play.expect(Locator.text(labelsEn.sent)).toExist()
      yield* play
        .expect(Locator.text(labelsHu.sent))
        .toBeAbsent()
      const translatedAssign = HtmlLocator.role("button", {
        name: labelsEn.assignPage
      })
      yield* play.expect(translatedAssign).toHaveText(labelsEn.assign)
      yield* play
        .expect(HtmlLocator.role("img", { name: labelsEn.images[0] ?? "" }))
        .toExist()
      yield* play
        .expect(HtmlLocator.role("img", { name: labelsEn.images[1] ?? "" }))
        .toExist()
      yield* play.click(translatedAssign)
      expect(play.root.emitted).toStrictEqual([
        SubmissionCardEvents.RequestedAssign({ submissionId: "sub-1" }),
        SubmissionCardEvents.RequestedAssign({ submissionId: "sub-1" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("shows the assigned session and issue badges in order without an assign action", () =>
    Effect.gen(function*() {
      const assigned: Submission = {
        ...submission,
        id: "sub-2",
        sessionId: "s-w27",
        issueKey: "SHOP-101"
      }
      const scene = yield* HtmlScene.make(
        SubmissionCard,
        unassignedProps({ submission: assigned })
      )

      scene
        .expect(Locator.attr("data-slot", "badge")).toHaveCount(2)
        .expect(Locator.attr("data-variant", "secondary")).toHaveCount(2)
        .expect(Locator.attr("data-slot", "card-footer")).toHaveText(
          "s-w27SHOP-101"
        )
        .expect(HtmlLocator.role("button")).toBeAbsent()
    }))

  it.effect("shows only the defined target badges and no assign button for each assigned shape", () =>
    Effect.gen(function*() {
      const sessionOnly = yield* HtmlScene.make(
        SubmissionCard,
        unassignedProps({
          submission: { ...submission, sessionId: "s-w27" }
        })
      )
      sessionOnly
        .expect(Locator.attr("data-slot", "badge")).toHaveCount(1)
        .expect(Locator.text("s-w27")).toExist()
        .expect(Locator.text("SHOP-101")).toBeAbsent()
        .expect(HtmlLocator.role("button")).toBeAbsent()

      const issueOnly = yield* HtmlScene.make(
        SubmissionCard,
        unassignedProps({
          submission: { ...submission, issueKey: "SHOP-101" }
        })
      )
      issueOnly
        .expect(Locator.attr("data-slot", "badge")).toHaveCount(1)
        .expect(Locator.text("SHOP-101")).toExist()
        .expect(Locator.text("s-w27")).toBeAbsent()
        .expect(HtmlLocator.role("button")).toBeAbsent()
    }))

  it.effect("renders an empty mark area for a submission without marks", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        SubmissionCard,
        unassignedProps({
          submission: { ...submission, marks: [] },
          labels: { ...labelsHu, images: [] }
        })
      )
      yield* play.expect(Locator.tag("figure")).toBeAbsent()
      yield* play
        .expect(Locator.attr("data-slot", "card-content"))
        .toHaveText("")
      yield* play
        .expect(
          HtmlLocator.role("button", { name: labelsHu.assignPage })
        )
        .toExist()
      yield* play.click(
        HtmlLocator.role("button", { name: labelsHu.assignPage })
      )
      expect(play.root.emitted).toStrictEqual([
        SubmissionCardEvents.RequestedAssign({ submissionId: "sub-1" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))
})
