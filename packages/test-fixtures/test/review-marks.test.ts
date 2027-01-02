import { describe, expect, it } from "@effect/vitest"
import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { Marker } from "@easter-review-desk/domain-schemas/mark"
import { Review, Single } from "@easter-review-desk/domain-schemas/review"
import { createTranslations } from "@easter-review-desk/i18n/runtime"
import { PictureMarkDraft } from "@easter-review-desk/ui-picture-mark-overlay/picture-mark-overlay"
import { Effect, Schema } from "effect"
import {
  applyMarkChange,
  MarkSampleChange,
  MarkSampleLabels,
  SAMPLE_DRAFT,
  SAMPLE_MARKERS,
  SAMPLE_PICTURE_WIDTH,
  SAMPLE_REVIEW_ID,
  sampleMarkLabels,
  sampleRowLabels
} from "../src/browser/review-marks-samples.ts"
import {
  formatReviewTemplate,
  formatReviewTab,
  reviewExampleImage,
  reviewExampleIssueKey,
  reviewExampleIssueTitle,
  reviewExampleLabels,
  reviewExampleNow,
  reviewExampleReview,
  reviewExampleSnapshot,
  reviewExampleViewerClass,
  reviewExampleViewerImageClass,
  ReviewExampleLabels
} from "../src/browser/review-decisions.ts"

const languages: ReadonlyArray<Language> = ["hu", "en"]

function sampleMarker(id: string): Marker {
  const marker = SAMPLE_MARKERS.find((entry) => entry.id === id)
  if (marker === undefined) {
    throw new Error("Missing sample marker: " + id)
  }
  return marker
}

describe("review marks sample", () => {
  for (const language of languages) {
    it.effect(
      "builds the " + language + " mark labels and row labels from the real catalogue",
      () =>
        Effect.gen(function*() {
          const translations = yield* Effect.promise(() =>
            createTranslations(language)
          )
          const labels = sampleMarkLabels(
            translations.getFixedT(language, "web")
          )

          if (language === "en") {
            expect(labels).toStrictEqual({
              list: {
                title: "Marks",
                empty: "No marks",
                agent: "Agent",
                user: "You",
                edit: "Edit",
                delete: "Delete",
                color: "Mark color",
                colorNames: {
                  red: "Red",
                  blue: "Blue",
                  green: "Green",
                  yellow: "Yellow",
                  purple: "Purple"
                },
                shape: "Mark shape",
                shapeNames: {
                  rect: "Rectangle",
                  ellipse: "Circle"
                },
                save: "Save",
                cancel: "Cancel"
              },
              picture: "Image",
              pixels: "800 px",
              draw: "Draw a mark",
              names: [
                { id: "mark-1", name: "Mark 1, Image" },
                { id: "mark-2", name: "Mark 2, Image" }
              ],
              rows: [
                {
                  id: "mark-1",
                  note: "Text of mark 1",
                  edit: "Edit mark 1",
                  delete: "Delete mark 1"
                },
                {
                  id: "mark-2",
                  note: "Text of mark 2",
                  edit: "Edit mark 2",
                  delete: "Delete mark 2"
                }
              ]
            })
          } else {
            expect(labels).toStrictEqual({
              list: {
                title: "Jelölések",
                empty: "Nincs jelölés",
                agent: "Agent",
                user: "Te",
                edit: "Szerkesztés",
                delete: "Törlés",
                color: "A jelölés színe",
                colorNames: {
                  red: "Piros",
                  blue: "Kék",
                  green: "Zöld",
                  yellow: "Sárga",
                  purple: "Lila"
                },
                shape: "A jelölés alakja",
                shapeNames: {
                  rect: "Téglalap",
                  ellipse: "Kör"
                },
                save: "Mentés",
                cancel: "Mégse"
              },
              picture: "Kép",
              pixels: "800 px",
              draw: "Jelölés rajzolása",
              names: [
                { id: "mark-1", name: "1. jelölés, Kép" },
                { id: "mark-2", name: "2. jelölés, Kép" }
              ],
              rows: [
                {
                  id: "mark-1",
                  note: "A 1. jelölés szövege",
                  edit: "1. jelölés szerkesztése",
                  delete: "1. jelölés törlése"
                },
                {
                  id: "mark-2",
                  note: "A 2. jelölés szövege",
                  edit: "2. jelölés szerkesztése",
                  delete: "2. jelölés törlése"
                }
              ]
            })
          }
          expect(Schema.is(MarkSampleLabels)(labels)).toBe(true)

          if (language === "en") {
            expect(sampleRowLabels(labels, { id: "mark-1" })).toStrictEqual({
              note: "Text of mark 1",
              edit: "Edit mark 1",
              delete: "Delete mark 1"
            })
            expect(sampleRowLabels(labels, { id: "mark-2" })).toStrictEqual({
              note: "Text of mark 2",
              edit: "Edit mark 2",
              delete: "Delete mark 2"
            })
            expect(sampleRowLabels(labels, { id: "mark-new" })).toStrictEqual({
              note: "Marks",
              edit: "Edit",
              delete: "Delete"
            })
          } else {
            expect(sampleRowLabels(labels, { id: "mark-1" })).toStrictEqual({
              note: "A 1. jelölés szövege",
              edit: "1. jelölés szerkesztése",
              delete: "1. jelölés törlése"
            })
            expect(sampleRowLabels(labels, { id: "mark-2" })).toStrictEqual({
              note: "A 2. jelölés szövege",
              edit: "2. jelölés szerkesztése",
              delete: "2. jelölés törlése"
            })
            expect(sampleRowLabels(labels, { id: "mark-new" })).toStrictEqual({
              note: "Jelölések",
              edit: "Szerkesztés",
              delete: "Törlés"
            })
          }
        })
    )
  }

  it.effect("keeps the sample marks, draft and identifiers as valid fixed data", () =>
    Effect.sync(() => {
      expect(SAMPLE_REVIEW_ID).toBe("review-1")
      expect(SAMPLE_PICTURE_WIDTH).toBe(800)
      expect(SAMPLE_MARKERS).toStrictEqual([
        {
          id: "mark-1",
          n: 1,
          author: "agent",
          x: 0.125,
          y: 0.25,
          w: 0.375,
          h: 0.5,
          note: "Check contrast"
        },
        {
          id: "mark-2",
          n: 2,
          author: "user",
          color: "purple",
          shape: "ellipse",
          x: 0.5,
          y: 0.5,
          w: 0.25,
          h: 0.25,
          note: "Spacing"
        }
      ])
      for (const marker of SAMPLE_MARKERS) {
        expect(Schema.is(Marker)(marker)).toBe(true)
      }
      expect(SAMPLE_DRAFT).toStrictEqual({
        x: 0.125,
        y: 0.78,
        w: 0.25,
        h: 0.15,
        color: "blue",
        shape: "rect"
      })
      expect(Schema.is(PictureMarkDraft)(SAMPLE_DRAFT)).toBe(true)
    })
  )

  it.effect(
    "applies note, colour and shape edits without mutating the original mark",
    () =>
      Effect.sync(() => {
        const userMarker = sampleMarker("mark-2")
        const original = { ...userMarker }
        const edited = applyMarkChange(userMarker, {
          note: "Spacing and rhythm",
          color: "green",
          shape: "rect"
        })

        expect(edited).not.toBe(userMarker)
        expect(edited).toStrictEqual({
          id: "mark-2",
          n: 2,
          author: "user",
          color: "green",
          shape: "rect",
          x: 0.5,
          y: 0.5,
          w: 0.25,
          h: 0.25,
          note: "Spacing and rhythm"
        })
        expect(userMarker).toStrictEqual(original)
        expect(Schema.is(Marker)(edited)).toBe(true)

        expect(
          applyMarkChange(sampleMarker("mark-1"), { note: "Darker text" })
        ).toStrictEqual({
          id: "mark-1",
          n: 1,
          author: "agent",
          x: 0.125,
          y: 0.25,
          w: 0.375,
          h: 0.5,
          note: "Darker text"
        })
        const noteOnly = applyMarkChange(sampleMarker("mark-1"), {
          note: "Darker text"
        })
        expect(noteOnly).not.toHaveProperty("color")
        expect(noteOnly).not.toHaveProperty("shape")

        expect(
          applyMarkChange(userMarker, { note: "Kept look" })
        ).toStrictEqual({
          id: "mark-2",
          n: 2,
          author: "user",
          color: "purple",
          shape: "ellipse",
          x: 0.5,
          y: 0.5,
          w: 0.25,
          h: 0.25,
          note: "Kept look"
        })

        expect(
          applyMarkChange(userMarker, { note: "Spacing", color: "yellow" })
        ).toStrictEqual({
          id: "mark-2",
          n: 2,
          author: "user",
          color: "yellow",
          shape: "ellipse",
          x: 0.5,
          y: 0.5,
          w: 0.25,
          h: 0.25,
          note: "Spacing"
        })

        expect(
          applyMarkChange(userMarker, { note: "Spacing", shape: "rect" })
        ).toStrictEqual({
          id: "mark-2",
          n: 2,
          author: "user",
          color: "purple",
          shape: "rect",
          x: 0.5,
          y: 0.5,
          w: 0.25,
          h: 0.25,
          note: "Spacing"
        })

        expect(
          applyMarkChange(sampleMarker("mark-1"), {
            note: "Check contrast",
            color: "red",
            shape: "ellipse"
          })
        ).toStrictEqual({
          id: "mark-1",
          n: 1,
          author: "agent",
          color: "red",
          shape: "ellipse",
          x: 0.125,
          y: 0.25,
          w: 0.375,
          h: 0.5,
          note: "Check contrast"
        })
      })
  )

  it.effect("guards the mark sample label and change shapes", () =>
    Effect.gen(function*() {
      const translations = yield* Effect.promise(() =>
        createTranslations("en")
      )
      const labels = sampleMarkLabels(translations.getFixedT("en", "web"))

      expect(Schema.is(MarkSampleLabels)(labels)).toBe(true)
      expect(
        Schema.is(MarkSampleLabels)({ ...labels, names: [], rows: [] })
      ).toBe(true)

      const withoutList: Record<string, unknown> = { ...labels }
      delete withoutList.list
      const withoutPicture: Record<string, unknown> = { ...labels }
      delete withoutPicture.picture
      const colorsWithoutPurple: Record<string, unknown> = {
        ...labels.list.colorNames
      }
      delete colorsWithoutPurple.purple
      const shapesWithoutEllipse: Record<string, unknown> = {
        ...labels.list.shapeNames
      }
      delete shapesWithoutEllipse.ellipse

      const invalidLabels: ReadonlyArray<unknown> = [
        null,
        undefined,
        "Marks",
        42,
        true,
        [],
        {},
        withoutList,
        withoutPicture,
        { ...labels, names: [{ id: "mark-1" }] },
        {
          ...labels,
          rows: [{ id: "mark-1", note: "Text", edit: "Edit", delete: 4 }]
        },
        { ...labels, list: { ...labels.list, title: 7 } },
        { ...labels, list: { ...labels.list, colorNames: colorsWithoutPurple } },
        { ...labels, list: { ...labels.list, shapeNames: shapesWithoutEllipse } },
        {
          ...labels,
          list: {
            ...labels.list,
            shapeNames: { rect: "Rectangle", ellipse: 5 }
          }
        }
      ]
      for (const value of invalidLabels) {
        expect(Schema.is(MarkSampleLabels)(value)).toBe(false)
      }

      const validChanges: ReadonlyArray<unknown> = [
        { note: "Spacing" },
        { note: "Spacing", color: "purple" },
        { note: "Spacing", shape: "ellipse" },
        { note: "Spacing", color: "blue", shape: "rect" }
      ]
      for (const change of validChanges) {
        expect(Schema.is(MarkSampleChange)(change)).toBe(true)
      }

      const invalidChanges: ReadonlyArray<unknown> = [
        null,
        undefined,
        "Spacing",
        7,
        [],
        {},
        { color: "purple" },
        { shape: "ellipse" },
        { note: 7 },
        { note: "Spacing", color: "orange" },
        { note: "Spacing", color: null },
        { note: "Spacing", shape: "triangle" },
        { note: "Spacing", shape: 2 }
      ]
      for (const change of invalidChanges) {
        expect(Schema.is(MarkSampleChange)(change)).toBe(false)
      }
    })
  )
})

describe("review comparison sample", () => {
  for (const language of languages) {
    it.effect(
      "builds the " + language + " review labels from the real catalogue",
      () =>
        Effect.gen(function*() {
          const labels = yield* Effect.promise(() =>
            reviewExampleLabels(language)
          )

          if (language === "en") {
            expect(labels).toStrictEqual({
              language: "en",
              leave: {
                description: "Your comment and mark won’t be saved.",
                discard: "Discard",
                stay: "Stay",
                title: "Discard the unfinished comment?"
              },
              frame: {
                back: "Back",
                full: "Full screen",
                fullHint: "Full screen shows only this item in the window.",
                exit: "Exit full screen",
                escape: "Esc",
                queue: "Inbox navigation",
                previous: "Previous waiting item",
                next: "Next waiting item",
                resize: "Resize the viewer and decision panel",
                resizeMarks: "Resize the decision panel and mark list"
              },
              sidePanel: {
                tabs: {
                  decision: "Decision",
                  facts: "Details"
                },
                decision: {
                  options: "Options",
                  recommended: "Recommended",
                  comment: "Comment or requested change",
                  accept: "Accept",
                  change: "Accept with changes",
                  reject: "Reject all",
                  optionHint: "Choose an option to accept.",
                  noteHint: "Add a comment to request changes or reject.",
                  outcomes: {
                    accepted: "Accepted",
                    "accepted-with-changes": "Accepted with changes",
                    rejected: "Rejected"
                  }
                },
                comments: {
                  addComment: "New comment on the whole item",
                  commentScope: "What does this comment apply to?",
                  commentHint:
                    "This comment applies to the whole item. To comment on a specific detail, draw a mark.",
                  send: "Send",
                  author: {
                    agent: "Agent",
                    user: "You",
                    initials: "YOU"
                  }
                },
                rounds: {
                  decided: "Your decision",
                  author: {
                    agent: "Agent",
                    user: "You",
                    initials: "YOU"
                  }
                },
                facts: {
                  issue: "Issue",
                  session: "Session",
                  page: "Page",
                  tags: "Tags",
                  received: "Received"
                }
              },
              statuses: {
                "waiting-user": "Waiting for you",
                "waiting-agent": "Waiting for the agent",
                decided: "Decided",
                superseded: "Superseded"
              },
              kindSingle: "Single image",
              now: "now",
              noOption: "None of these",
              positionOne: "1 / 1",
              waitingZero: "0 waiting",
              sentNow: "Sent by the agent · now",
              templates: {
                position: "{{index, number}} / {{total, number}}",
                comments: "Comments (<part>{{total, number}}</part>)",
                rounds: "Rounds (<part>{{total, number}}</part>)",
                round: "Round {{n, number}}"
              }
            })
          } else {
            expect(labels).toStrictEqual({
              language: "hu",
              leave: {
                description: "A beírt megjegyzés és a jelölés nem mentődik.",
                discard: "Eldobom",
                stay: "Maradok",
                title: "Eldobod a félkész megjegyzést?"
              },
              frame: {
                back: "Vissza",
                full: "Teljes képernyő",
                fullHint:
                  "Teljes képernyő: csak a tétel látszik, a teljes ablakban.",
                exit: "Kilépés a teljes képernyőből",
                escape: "Esc",
                queue: "Várakozók közötti navigáció",
                previous: "Előző váró",
                next: "Következő váró",
                resize: "A nézet és a döntési panel méretezése",
                resizeMarks:
                  "A döntési panel és a jelölések listájának méretezése"
              },
              sidePanel: {
                tabs: {
                  decision: "Döntés",
                  facts: "Adatok"
                },
                decision: {
                  options: "Lehetőségek",
                  recommended: "Javasolt",
                  comment: "Megjegyzés vagy kért változtatás",
                  accept: "Elfogadom",
                  change: "Elfogadom változtatással",
                  reject: "Egyik sem jó",
                  optionHint: "Az elfogadáshoz válassz egy lehetőséget.",
                  noteHint:
                    "A változtatáshoz vagy az elutasításhoz írj megjegyzést.",
                  outcomes: {
                    accepted: "Elfogadva",
                    "accepted-with-changes": "Elfogadva változtatással",
                    rejected: "Elutasítva"
                  }
                },
                comments: {
                  addComment: "Új megjegyzés az egész tételhez",
                  commentScope: "Mihez tartozik ez a megjegyzés?",
                  commentHint:
                    "Az egész tételhez tartozik, nem egy képhez vagy jelöléshez. Egy részlethez rajzolj jelölést.",
                  send: "Küldés",
                  author: {
                    agent: "Agent",
                    user: "Te",
                    initials: "TE"
                  }
                },
                rounds: {
                  decided: "Te döntöttél",
                  author: {
                    agent: "Agent",
                    user: "Te",
                    initials: "TE"
                  }
                },
                facts: {
                  issue: "Issue",
                  session: "Munkamenet",
                  page: "Oldal",
                  tags: "Címkék",
                  received: "Érkezett"
                }
              },
              statuses: {
                "waiting-user": "Rád vár",
                "waiting-agent": "Az agentre vár",
                decided: "Eldöntve",
                superseded: "Felülírva"
              },
              kindSingle: "Egy kép",
              now: "most",
              noOption: "Egyik sem",
              positionOne: "1 / 1",
              waitingZero: "0 vár",
              sentNow: "Az agent küldte · most",
              templates: {
                position: "{{index, number}} / {{total, number}}",
                comments: "Megjegyzések (<part>{{total, number}}</part>)",
                rounds: "Körök (<part>{{total, number}}</part>)",
                round: "{{n, number}}. kör"
              }
            })
          }
          expect(Schema.is(ReviewExampleLabels)(labels)).toBe(true)
        })
    )
  }

  it.effect(
    "formats the counted review templates and leaves unknown placeholders untouched",
    () =>
      Effect.gen(function*() {
        const english = yield* Effect.promise(() =>
          reviewExampleLabels("en")
        )
        const hungarian = yield* Effect.promise(() =>
          reviewExampleLabels("hu")
        )

        expect(
          formatReviewTemplate(english.templates.comments, { total: 2 }, "en")
        ).toBe("Comments (2)")
        expect(
          formatReviewTemplate(english.templates.rounds, { total: 3 }, "en")
        ).toBe("Rounds (3)")
        expect(
          formatReviewTemplate(english.templates.round, { n: 1 }, "en")
        ).toBe("Round 1")
        expect(
          formatReviewTemplate(english.templates.comments, { total: 1200 }, "en")
        ).toBe("Comments (1,200)")
        expect(
          formatReviewTemplate(
            hungarian.templates.comments,
            { total: 2 },
            "hu"
          )
        ).toBe("Megjegyzések (2)")
        expect(
          formatReviewTemplate(hungarian.templates.rounds, { total: 3 }, "hu")
        ).toBe("Körök (3)")
        expect(
          formatReviewTemplate(hungarian.templates.round, { n: 2 }, "hu")
        ).toBe("2. kör")
        expect(
          formatReviewTemplate(
            "Round {{n, number}} of {{total, number}}",
            { n: 2 },
            "en"
          )
        ).toBe("Round 2 of {{total, number}}")
        expect(formatReviewTemplate("Round {{n}}", { n: 2 }, "en")).toBe(
          "Round {{n}}"
        )
      })
  )

  it.effect(
    "keeps the sample review, snapshot and labels aligned in both languages",
    () =>
      Effect.gen(function*() {
        expect(reviewExampleNow).toBe("2026-01-01T00:00:00.000Z")
        expect(new Date(reviewExampleNow).toISOString()).toBe(
          reviewExampleNow
        )
        expect(reviewExampleIssueKey).toBe("SHOP-101")
        expect(reviewExampleIssueTitle).toBe("Card layout")
        expect(reviewExampleViewerClass).toBe("review-example-viewer")
        expect(reviewExampleViewerImageClass).toBe(
          "review-example-viewer-image"
        )
        expect(
          reviewExampleImage.startsWith("data:image/svg+xml;charset=utf-8,")
        ).toBe(true)

        expect(Schema.is(Review)(reviewExampleReview)).toBe(true)
        const review = Schema.decodeUnknownSync(Single)(reviewExampleReview)

        expect(review.id).toBe("review-1")
        expect(review.kind).toBe("single")
        expect(review.title).toBe("Check the picture")
        expect(review.question).toBe("Is the layout right?")
        expect(review.issueKey).toBe("SHOP-101")
        expect(review.sessionId).toBe("session-134")
        expect(review.page).toBe("Checkout")
        expect(review.tags).toStrictEqual(["mobile", "cart"])
        expect(review.status).toBe("waiting-user")
        expect(review.createdAt).toBe(reviewExampleNow)
        expect(review.markers).toStrictEqual([])

        expect(
          review.options.map((option) => ({
            id: option.id,
            label: option.label,
            description: option.description,
            recommended: option.recommended
          }))
        ).toStrictEqual([
          {
            id: "compact",
            label: "Compact layout",
            description: "Shows the short card",
            recommended: true
          },
          {
            id: "full",
            label: "Full layout",
            description: "Shows every field",
            recommended: false
          }
        ])

        expect(
          review.comments.map((comment) => ({
            id: comment.id,
            author: comment.author,
            text: comment.text,
            at: comment.at
          }))
        ).toStrictEqual([
          {
            id: "comment-1",
            author: "agent",
            text: "Check the heading",
            at: reviewExampleNow
          },
          {
            id: "comment-2",
            author: "user",
            text: "Updated copy",
            at: reviewExampleNow
          }
        ])

        expect(
          review.rounds.map((round) => ({
            n: round.n,
            at: round.at,
            summary: round.summary,
            outcome: round.outcome,
            note: round.note
          }))
        ).toStrictEqual([
          {
            n: 1,
            at: reviewExampleNow,
            summary: "First pass",
            outcome: "accepted-with-changes",
            note: "Tighten spacing"
          },
          {
            n: 2,
            at: reviewExampleNow,
            summary: "Second pass",
            outcome: "accepted",
            note: ""
          }
        ])

        expect(review.sides).toStrictEqual([
          {
            id: "a",
            label: "Result",
            shots: [
              {
                id: "shot-1",
                src: reviewExampleImage,
                width: 800,
                measuredWidth: 800,
                height: 600,
                capturedAt: reviewExampleNow,
                commit: "abc1234"
              }
            ]
          }
        ])
        expect(
          decodeURIComponent(
            reviewExampleImage.slice(
              "data:image/svg+xml;charset=utf-8,".length
            )
          )
        ).toContain(
          '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360">'
        )

        expect(reviewExampleSnapshot).toStrictEqual({
          reviews: [reviewExampleReview],
          decisions: [],
          submissions: [],
          sessions: [],
          issues: [{ key: "SHOP-101", title: "Card layout" }]
        })

        const expectedByLanguage = {
          en: {
            status: "Waiting for you",
            kind: "Single image",
            authorAgent: "Agent",
            authorUser: "You",
            comments: "Comments (2)",
            rounds: "Rounds (2)"
          },
          hu: {
            status: "Rád vár",
            kind: "Egy kép",
            authorAgent: "Agent",
            authorUser: "Te",
            comments: "Megjegyzések (2)",
            rounds: "Körök (2)"
          }
        }
        for (const language of languages) {
          const labels = yield* Effect.promise(() =>
            reviewExampleLabels(language)
          )
          const expected = expectedByLanguage[language]
          expect(labels.statuses[review.status]).toBe(expected.status)
          expect(labels.kindSingle).toBe(expected.kind)
          expect(labels.sidePanel.comments.author.agent).toBe(
            expected.authorAgent
          )
          expect(labels.sidePanel.comments.author.user).toBe(expected.authorUser)
          expect(labels.sidePanel.rounds.author.user).toBe(expected.authorUser)
          expect(
            review.options
              .filter((option) => option.recommended)
              .map((option) => option.label)
          ).toStrictEqual(["Compact layout"])
          expect(formatReviewTab(labels.templates.comments, review.comments.length, language))
            .toStrictEqual([language === "hu" ? "Megjegyzések (" : "Comments (", "2", ")"])
          expect(formatReviewTab(labels.templates.rounds, review.rounds.length, language))
            .toStrictEqual([language === "hu" ? "Körök (" : "Rounds (", "2", ")"])
          expect(() => formatReviewTab("Invalid", 2, language)).toThrow("Missing or repeated count")
          expect(formatReviewTemplate(labels.templates.comments, {
            total: review.comments.length
          }, language)).toBe(expected.comments)
          expect(formatReviewTemplate(labels.templates.rounds, {
            total: review.rounds.length
          }, language)).toBe(expected.rounds)
        }
      })
  )

  it.effect("guards the review comparison label shapes", () =>
    Effect.gen(function*() {
      const english = yield* Effect.promise(() => reviewExampleLabels("en"))
      const hungarian = yield* Effect.promise(() => reviewExampleLabels("hu"))

      expect(Schema.is(ReviewExampleLabels)(english)).toBe(true)
      expect(Schema.is(ReviewExampleLabels)(hungarian)).toBe(true)

      const withoutLanguage: Record<string, unknown> = { ...english }
      delete withoutLanguage.language
      const withoutTemplates: Record<string, unknown> = { ...english }
      delete withoutTemplates.templates
      const frameWithoutBack: Record<string, unknown> = { ...english.frame }
      delete frameWithoutBack.back
      const outcomesWithoutRejected: Record<string, unknown> = {
        ...english.sidePanel.decision.outcomes
      }
      delete outcomesWithoutRejected.rejected
      const statusesWithoutDecided: Record<string, unknown> = {
        ...english.statuses
      }
      delete statusesWithoutDecided.decided

      const invalidLabels: ReadonlyArray<unknown> = [
        null,
        undefined,
        "labels",
        12,
        true,
        [],
        {},
        withoutLanguage,
        withoutTemplates,
        { ...english, language: "de" },
        { ...english, frame: frameWithoutBack },
        { ...english, frame: { ...english.frame, back: "" } },
        {
          ...english,
          sidePanel: {
            ...english.sidePanel,
            decision: {
              ...english.sidePanel.decision,
              outcomes: outcomesWithoutRejected
            }
          }
        },
        { ...english, statuses: statusesWithoutDecided },
        {
          ...english,
          statuses: { ...english.statuses, decided: 1 }
        },
        {
          ...english,
          templates: { ...english.templates, comments: "" }
        },
        { ...english, now: "" },
        { ...english, positionOne: 1 }
      ]
      for (const value of invalidLabels) {
        expect(Schema.is(ReviewExampleLabels)(value)).toBe(false)
      }
    })
  )
})
