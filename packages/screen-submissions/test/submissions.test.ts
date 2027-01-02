import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { Submission } from "@easter-review-desk/domain-schemas/submission"
import {
  AssignDialogPopupId,
  AssignmentOutcome,
  AssignmentResult,
  AssignmentTarget
} from "@easter-review-desk/ui-assign-dialog/assign-dialog"
import type { AssignDialogLabels } from "@easter-review-desk/ui-assign-dialog/assign-dialog"
import {
  SubmissionsScreen,
  SubmissionsScreenEvents,
  SubmissionsScreenLabels
} from "../src/submissions.ts"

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

const kosar: Submission = {
  id: "sub-1",
  pageUrl: "https://shop.example/kosar",
  pageTitle: "Kosár",
  sentAt: "2026-01-05T00:00:00.000Z",
  marks: [
    {
      picture,
      note: "A termék ára nehezen olvasható."
    },
    {
      picture: secondPicture,
      note: "A kosár gomb nem látszik."
    }
  ]
}

const kezdolap: Submission = {
  id: "sub-2",
  pageUrl: "https://shop.example/",
  pageTitle: "Kezdőlap",
  sentAt: "2026-01-03T00:00:00.000Z",
  marks: [
    {
      picture,
      note: "A fejléc elcsúszik."
    }
  ]
}

const penztar: Submission = {
  id: "sub-3",
  pageUrl: "https://shop.example/penztar",
  pageTitle: "Pénztár",
  sentAt: "2026-01-04T00:00:00.000Z",
  sessionId: "s-w20",
  issueKey: "SHOP-102",
  marks: [
    {
      picture,
      note: "Az összeg nem frissül."
    }
  ]
}

const szallitas: Submission = {
  id: "sub-4",
  pageUrl: "https://shop.example/szallitas",
  pageTitle: "Szállítás",
  sentAt: "2026-01-02T00:00:00.000Z",
  issueKey: "SHOP-103",
  marks: [
    {
      picture,
      note: "Hiányzik a cím."
    }
  ]
}

const kapcsolat: Submission = {
  id: "sub-5",
  pageUrl: "https://shop.example/kapcsolat",
  pageTitle: "Kapcsolat",
  sentAt: "2026-01-01T00:00:00.000Z",
  marks: []
}

const allSubmissions: ReadonlyArray<Submission> = [
  kezdolap,
  penztar,
  kosar,
  szallitas,
  kapcsolat
]

const kosarAssigned: Submission = {
  ...kosar,
  sessionId: "s-w27",
  issueKey: "SHOP-101"
}

const submissionsAfterAssign: ReadonlyArray<Submission> = [
  kezdolap,
  penztar,
  kosarAssigned,
  szallitas,
  kapcsolat
]

const dialogLabelsHu: AssignDialogLabels = {
  title: "Mihez tartozik?",
  session: "Munkamenet",
  issue: "Issue",
  unset: "Nincs megadva",
  cancel: "Mégse",
  assign: "Hozzárendelés",
  assigned: "Beküldés hozzárendelve",
  missing: "A beküldés nem található.",
  failed: "A hozzárendelés nem mentődött.",
  toast: {
    region: "Értesítések",
    info: "Értesítés",
    error: "Hiba",
    close: "Értesítés bezárása"
  }
}

const dialogLabelsEn: AssignDialogLabels = {
  title: "What does it belong to?",
  session: "Session",
  issue: "Issue",
  unset: "Not set",
  cancel: "Cancel",
  assign: "Assign",
  assigned: "Submission assigned",
  missing: "The submission was not found.",
  failed: "The assignment was not saved.",
  toast: {
    region: "Notifications",
    info: "Notification",
    error: "Error",
    close: "Close notification"
  }
}

const labelsHu: SubmissionsScreenLabels = {
  title: "Beküldések",
  unassigned: "Nem hozzárendelt",
  assigned: "Hozzárendelt",
  empty: "Nincs beküldés ebben a csoportban.",
  dialog: dialogLabelsHu
}

const labelsEn: SubmissionsScreenLabels = {
  title: "Submissions",
  unassigned: "Unassigned",
  assigned: "Assigned",
  empty: "No submissions in this group.",
  dialog: dialogLabelsEn
}

const descriptionHu = (pageTitle: string) =>
  `Beküldés: ${pageTitle}. Válassz munkamenetet, issue-t vagy mindkettőt. Az egyik is elég.`

const descriptionEn = (pageTitle: string) =>
  `Submission: ${pageTitle}. Choose a session, an issue or both. One is enough.`

const assignedResult = (
  attempt: number,
  sessionId?: string,
  issueKey?: string
): AssignmentResult => ({
  attempt,
  submissionId: kosar.id,
  outcome: AssignmentOutcome.Assigned({
    ...(sessionId === undefined ? {} : { sessionId }),
    ...(issueKey === undefined ? {} : { issueKey })
  })
})

const missingResult = (attempt: number): AssignmentResult => ({
  attempt,
  submissionId: kosar.id,
  outcome: AssignmentOutcome.Missing()
})

const failedResult = (attempt: number): AssignmentResult => ({
  attempt,
  submissionId: kosar.id,
  outcome: AssignmentOutcome.Failed()
})

const ScreenHarnessMessage = UiSchema.TaggedEnum({
  RequestedAssign: {
    attempt: Schema.Int,
    submissionId: Schema.String,
    assignment: AssignmentTarget
  }
})

const ScreenHarnessProps = Schema.Struct({
  submissions: Schema.Array(Submission),
  sessions: Schema.Array(Schema.String),
  issues: Schema.Array(Schema.String),
  labels: SubmissionsScreenLabels,
  english: Schema.Boolean,
  active: Schema.Boolean,
  result: Schema.optional(AssignmentResult)
})

type ScreenHarnessProps = typeof ScreenHarnessProps.Type

const ScreenHarness = Html.component({
  name: "SubmissionsScreenHarness",
  props: ScreenHarnessProps,
  model: Schema.Boolean,
  message: ScreenHarnessMessage,
  events: SubmissionsScreenEvents
}).make({
  init: () => false,
  update: {
    RequestedAssign: ($, { attempt, submissionId, assignment }) =>
      $.emit(
        SubmissionsScreenEvents.RequestedAssign({
          attempt,
          submissionId,
          assignment
        })
      )
  },
  view: (h) => {
    const labels = h.props.labels
    const english = h.props.english
    return SubmissionsScreen(h, {
      submissions: h.props.submissions,
      active: h.props.active,
      sessions: h.props.sessions,
      issues: h.props.issues,
      labels,
      ...(h.props.result === undefined ? {} : { result: h.props.result }),
      formatCount: String,
      formatSent: (submission) =>
        english ? `Sent: ${submission.id}` : `Beküldve: ${submission.id}`,
      formatImageAlt: (pageTitle, number) =>
        english
          ? `${pageTitle}, image ${String(number)}`
          : `${pageTitle}, ${String(number)}. jelölés képe`,
      formatAssignPage: (pageTitle) =>
        english ? `Assign: ${pageTitle}` : `Hozzárendelés: ${pageTitle}`,
      formatDescription: (pageTitle) =>
        english ? descriptionEn(pageTitle) : descriptionHu(pageTitle),
      onEmit: {
        RequestedAssign: ({ attempt, submissionId, assignment }) =>
          ScreenHarnessMessage.RequestedAssign({
            attempt,
            submissionId,
            assignment
          })
      }
    })
  }
})

interface ScreenInput {
  readonly submissions?: ReadonlyArray<Submission>
  readonly sessions?: ReadonlyArray<string>
  readonly issues?: ReadonlyArray<string>
  readonly labels?: SubmissionsScreenLabels
  readonly english?: boolean
  readonly active?: boolean
  readonly result?: AssignmentResult
}

const screenProps = (input: ScreenInput = {}): ScreenHarnessProps => ({
  submissions: input.submissions ?? allSubmissions,
  sessions: input.sessions ?? ["s-w27", "none"],
  issues: input.issues ?? ["SHOP-101", "none"],
  labels: input.labels ?? labelsHu,
  english: input.english ?? false,
  active: input.active ?? true,
  ...(input.result === undefined ? {} : { result: input.result })
})

const titlesIn = (
  root: {
    readonly all: (
      locator: Locator.Locator
    ) => ReadonlyArray<Locator.Node>
  },
  group: Locator.Locator
) =>
  root
    .all(Locator.inside(group, Locator.attr("data-slot", "card-title")))
    .map((node) => Locator.textOf(node))

describe("SubmissionsScreen", () => {
  it.effect("renders the title and both empty groups", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        ScreenHarness,
        screenProps({ submissions: [] })
      )
      const screen = HtmlLocator.role("region", { name: labelsHu.title })
      const unassignedGroup = HtmlLocator.role("region", {
        name: labelsHu.unassigned
      })
      const assignedGroup = HtmlLocator.role("region", {
        name: labelsHu.assigned
      })
      const assignedHeading = HtmlLocator.role("heading", {
        name: "Hozzárendelt (0)",
        level: 2
      })

      yield* play
        .expect(screen).toExist()
      yield* play
        .expect(
          HtmlLocator.role("heading", {
            name: labelsHu.title,
            level: 1
          })
        ).toExist()
      yield* play
        .expect(unassignedGroup).toExist()
      yield* play
        .expect(assignedGroup).toExist()
      yield* play
        .expect(
          HtmlLocator.role("heading", {
            name: "Nem hozzárendelt (0)",
            level: 2
          })
        ).toExist()
      yield* play
        .expect(assignedHeading).toExist()
      yield* play
        .expect(assignedHeading).toHaveAttribute("tabindex", "-1")
      yield* play
        .expect(assignedHeading).toHaveAttribute("data-final-focus", false)
      yield* play
        .expect(Locator.inside(unassignedGroup, Locator.attr("data-slot", "empty")))
          .toExist()
      yield* play
        .expect(
          Locator.inside(
            unassignedGroup,
            Locator.attr("data-slot", "empty-title")
          )
        ).toHaveText(labelsHu.empty)
      yield* play
        .expect(Locator.inside(assignedGroup, Locator.attr("data-slot", "empty")))
          .toExist()
      yield* play
        .expect(
          Locator.inside(
            assignedGroup,
            Locator.attr("data-slot", "empty-title")
          )
        ).toHaveText(labelsHu.empty)
      yield* play
        .expect(Locator.attr("data-slot", "card")).toBeAbsent()
      yield* play
        .expect(Locator.attr("data-slot", "dialog-content")).toBeAbsent()
      yield* play
        .expect(Locator.attr("data-slot", "toast")).toBeAbsent()
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("groups submissions into unassigned and assigned, newest first, with card content and live translated labels", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(ScreenHarness, screenProps())
      const unassignedGroup = HtmlLocator.role("region", {
        name: labelsHu.unassigned
      })
      const assignedGroup = HtmlLocator.role("region", {
        name: labelsHu.assigned
      })

      yield* play.expect(unassignedGroup).toExist()
      yield* play.expect(assignedGroup).toExist()
      yield* play
        .expect(
          HtmlLocator.role("heading", {
            name: "Nem hozzárendelt (3)",
            level: 2
          })
        )
        .toExist()
      yield* play
        .expect(
          HtmlLocator.role("heading", {
            name: "Hozzárendelt (2)",
            level: 2
          })
        )
        .toExist()
      yield* play.expect(Locator.attr("data-slot", "card")).toHaveCount(5)
      expect(titlesIn(play.root, unassignedGroup)).toStrictEqual([
        "Kosár",
        "Kezdőlap",
        "Kapcsolat"
      ])
      expect(titlesIn(play.root, assignedGroup)).toStrictEqual([
        "Pénztár",
        "Szállítás"
      ])
      yield* play.expect(Locator.text("Beküldve: sub-1")).toExist()
      yield* play
        .expect(
          HtmlLocator.role("img", {
            name: "Kosár, 1. jelölés képe"
          })
        )
        .toExist()
      yield* play
        .expect(
          HtmlLocator.role("img", {
            name: "Kosár, 2. jelölés képe"
          })
        )
        .toExist()
      yield* play
        .expect(
          HtmlLocator.role("button", {
            name: "Hozzárendelés: Kosár"
          })
        )
        .toExist()
      yield* play
        .expect(
          HtmlLocator.role("button", {
            name: "Hozzárendelés: Kapcsolat"
          })
        )
        .toExist()
      yield* play
        .expect(
          HtmlLocator.role("button", {
            name: "Hozzárendelés: Pénztár"
          })
        )
        .toBeAbsent()
      yield* play
        .expect(
          HtmlLocator.role("button", {
            name: "Hozzárendelés: Szállítás"
          })
        )
        .toBeAbsent()
      yield* play.expect(Locator.text("s-w20")).toExist()
      yield* play.expect(Locator.text("SHOP-102")).toExist()
      yield* play.expect(Locator.text("SHOP-103")).toExist()

      play.root.setProps(
        screenProps({
          labels: labelsEn,
          english: true
        })
      )
      yield* play
        .expect(HtmlLocator.role("region", { name: labelsEn.title }))
        .toExist()
      yield* play
        .expect(
          HtmlLocator.role("heading", { name: labelsEn.title, level: 1 })
        )
        .toExist()
      yield* play
        .expect(
          HtmlLocator.role("heading", {
            name: "Unassigned (3)",
            level: 2
          })
        )
        .toExist()
      yield* play
        .expect(
          HtmlLocator.role("heading", {
            name: "Assigned (2)",
            level: 2
          })
        )
        .toExist()
      yield* play.expect(Locator.text("Sent: sub-1")).toExist()
      yield* play
        .expect(
          HtmlLocator.role("img", {
            name: "Kosár, image 1"
          })
        )
        .toExist()
      yield* play
        .expect(
          HtmlLocator.role("button", {
            name: "Assign: Kosár"
          })
        )
        .toExist()
      expect(
        titlesIn(
          play.root,
          HtmlLocator.role("region", { name: labelsEn.assigned })
        )
      ).toStrictEqual(["Pénztár", "Szállítás"])

      play.root.setProps(
        screenProps({
          submissions: [],
          labels: labelsEn,
          english: true
        })
      )
      yield* play
        .expect(
          HtmlLocator.role("heading", {
            name: "Unassigned (0)",
            level: 2
          })
        )
        .toExist()
      yield* play
        .expect(
          HtmlLocator.role("heading", {
            name: "Assigned (0)",
            level: 2
          })
        )
        .toExist()
      yield* play.expect(Locator.attr("data-slot", "empty")).toHaveCount(2)
      yield* play.expect(Locator.text(labelsEn.empty)).toHaveCount(2)
      yield* play.expect(Locator.attr("data-slot", "card")).toBeAbsent()
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("opens the dialog for the clicked card and keeps the opener available after cancel and backdrop", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(ScreenHarness, screenProps())
      const cardAssign = HtmlLocator.role("button", {
        name: "Hozzárendelés: Kosár"
      })
      const dialog = HtmlLocator.role("dialog", {
        name: labelsHu.dialog.title
      })

      yield* play.expect(dialog).toBeAbsent()
      yield* play.click(cardAssign)
      yield* play.expect(dialog).toExist()
      yield* play
        .expect(Locator.attr("data-slot", "dialog-description"))
        .toHaveText(descriptionHu("Kosár"))
      yield* play
        .expect(
          Locator.inside(
            dialog,
            HtmlLocator.role("combobox", {
              name: labelsHu.dialog.session
            })
          )
        )
        .toExist()
      yield* play
        .expect(
          Locator.inside(
            dialog,
            HtmlLocator.role("combobox", {
              name: labelsHu.dialog.issue
            })
          )
        )
        .toExist()
      yield* play
        .expect(
          Locator.inside(
            dialog,
            HtmlLocator.role("button", {
              name: labelsHu.dialog.assign
            })
          )
        )
        .toBeDisabled()
      yield* play.click(
        Locator.inside(
          dialog,
          HtmlLocator.role("button", {
            name: labelsHu.dialog.cancel
          })
        )
      )
      yield* play.expect(dialog).toBeAbsent()
      yield* play.expect(cardAssign).toBeEnabled()
      expect(play.root.emitted).toStrictEqual([])

      yield* play.click(cardAssign)
      yield* play.expect(dialog).toExist()
      yield* play.click(Locator.attr("data-dialog-backdrop"))
      yield* play.expect(dialog).toBeAbsent()
      yield* play.expect(cardAssign).toBeEnabled()
      yield* play
        .expect(
          HtmlLocator.role("heading", {
            name: "Hozzárendelt (2)",
            level: 2
          })
        )
        .toHaveAttribute("data-final-focus", false)
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("assigns with keyboard and mouse, locks controls while pending, forwards the exact target and focuses the assigned heading on success", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(ScreenHarness, screenProps())
      yield* play.click(
        HtmlLocator.role("button", {
          name: "Hozzárendelés: Kosár"
        })
      )
      const dialog = HtmlLocator.role("dialog", {
        name: labelsHu.dialog.title
      })
      const session = Locator.inside(
        dialog,
        HtmlLocator.role("combobox", {
          name: labelsHu.dialog.session
        })
      )
      const issue = Locator.inside(
        dialog,
        HtmlLocator.role("combobox", {
          name: labelsHu.dialog.issue
        })
      )
      const save = Locator.inside(
        dialog,
        HtmlLocator.role("button", {
          name: labelsHu.dialog.assign
        })
      )
      const cancel = Locator.inside(
        dialog,
        HtmlLocator.role("button", {
          name: labelsHu.dialog.cancel
        })
      )

      yield* play.keydown(session, "ArrowDown")
      yield* play.expect(session).toHaveAttribute("aria-expanded", "true")
      const content = Locator.and(Locator.attr("data-slot", "select-content"), Locator.attr("data-open"))
      yield* play.keydown(content, "ArrowDown")
      yield* play.keydown(content, "Enter")
      yield* play.click(issue)
      yield* play.click(HtmlLocator.role("option", { name: "SHOP-101" }))
      yield* play.click(save)
      yield* play.expect(session).toBeDisabled()
      yield* play.expect(issue).toBeDisabled()
      yield* play.expect(save).toBeDisabled()
      yield* play.expect(cancel).toBeDisabled()
      yield* play.click(Locator.attr("data-dialog-backdrop"))
      yield* play.expect(dialog).toExist()
      expect(play.root.emitted).toStrictEqual([
        SubmissionsScreenEvents.RequestedAssign({
          attempt: 1,
          submissionId: "sub-1",
          assignment: { sessionId: "s-w27", issueKey: "SHOP-101" }
        })
      ])

      play.root.setProps(
        screenProps({
          submissions: submissionsAfterAssign,
          result: assignedResult(1, "s-w27", "SHOP-101")
        })
      )
      yield* play.expect(dialog).toBeAbsent()
      const assignedHeading = HtmlLocator.role("heading", {
        name: "Hozzárendelt (3)",
        level: 2
      })
      yield* play.expect(assignedHeading).toExist()
      yield* play.expect(assignedHeading).toBeFocused()
      yield* play.expect(assignedHeading).toHaveAttribute("tabindex", "-1")
      yield* play
        .expect(assignedHeading)
        .toHaveAttribute("data-final-focus", AssignDialogPopupId)
      yield* play
        .expect(
          HtmlLocator.role("heading", {
            name: "Nem hozzárendelt (2)",
            level: 2
          })
        )
        .toExist()
      yield* play
        .expect(
          HtmlLocator.role("button", {
            name: "Hozzárendelés: Kosár"
          })
        )
        .toBeAbsent()
      yield* play.expect(Locator.text("s-w27")).toExist()
      yield* play.expect(Locator.text("SHOP-101")).toExist()
      const toast = Locator.attr("data-slot", "toast")
      yield* play.expect(toast).toExist()
      yield* play.expect(toast).toHaveAttribute("data-type", "info")
      yield* play
        .expect(
          HtmlLocator.role("group", {
            name: labelsHu.dialog.toast.info
          })
        )
        .toHaveText(labelsHu.dialog.assigned + "s-w27, SHOP-101")
      expect(play.root.emitted).toStrictEqual([
        SubmissionsScreenEvents.RequestedAssign({
          attempt: 1,
          submissionId: "sub-1",
          assignment: { sessionId: "s-w27", issueKey: "SHOP-101" }
        })
      ])

      const nextAssign = HtmlLocator.role("button", {
        name: "Hozzárendelés: Kezdőlap"
      })
      yield* play.click(nextAssign)
      yield* play.expect(dialog).toExist()
      yield* play
        .expect(assignedHeading)
        .toHaveAttribute("data-final-focus", false)
      yield* play.click(cancel)
      yield* play.expect(dialog).toBeAbsent()
      yield* play.expect(nextAssign).toBeEnabled()
      yield* play
        .expect(assignedHeading)
        .toHaveAttribute("data-final-focus", false)

      yield* play.click(
        Locator.inside(
          toast,
          HtmlLocator.role("button", {
            name: labelsHu.dialog.toast.close
          })
        )
      )
      yield* play.expect(toast).toBeAbsent()
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("announces an answer after navigation without reopening the old form", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(ScreenHarness, screenProps())
      const dialog = HtmlLocator.role("dialog", { name: labelsHu.dialog.title })
      yield* play.click(HtmlLocator.role("button", { name: "Hozzárendelés: Kosár" }))
      yield* play.click(Locator.inside(dialog, HtmlLocator.role("combobox", { name: labelsHu.dialog.issue })))
      yield* play.click(HtmlLocator.role("option", { name: "SHOP-101" }))
      yield* play.click(Locator.inside(dialog, HtmlLocator.role("button", { name: labelsHu.dialog.assign })))
      play.root.setProps(screenProps({ active: false }))
      yield* play.expect(dialog).toBeAbsent()
      yield* play.expect(Locator.attr("data-slot", "card")).toBeAbsent()
      play.root.setProps(screenProps({ active: false, result: failedResult(1) }))
      yield* play.expect(Locator.text(labelsHu.dialog.failed)).toExist()
      play.root.setProps(screenProps({ result: failedResult(1) }))
      yield* play.expect(dialog).toBeAbsent()
      yield* play.expect(Locator.text(labelsHu.dialog.failed)).toHaveCount(1)
      yield* play.expect(HtmlLocator.role("button", { name: "Hozzárendelés: Kosár" })).toBeEnabled()
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("keeps the submitted target and the open dialog when a refresh removes the card", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(ScreenHarness, screenProps())
      const dialog = HtmlLocator.role("dialog", { name: labelsHu.dialog.title })
      const issue = Locator.inside(dialog, HtmlLocator.role("combobox", { name: labelsHu.dialog.issue }))
      const assign = Locator.inside(dialog, HtmlLocator.role("button", { name: labelsHu.dialog.assign }))
      yield* play.click(HtmlLocator.role("button", { name: "Hozzárendelés: Kosár" }))
      yield* play.click(issue)
      yield* play.click(HtmlLocator.role("option", { name: "SHOP-101" }))
      yield* play.click(assign)
      const submissions = allSubmissions.filter((item) => item.id !== "sub-1")
      play.root.setProps(screenProps({ submissions }))
      yield* play.expect(dialog).toExist()
      yield* play.expect(assign).toBeDisabled()
      yield* play.expect(Locator.attr("data-slot", "dialog-description")).toHaveText(descriptionHu("Kosár"))
      play.root.setProps(screenProps({ submissions, result: missingResult(1) }))
      yield* play.expect(Locator.text(labelsHu.dialog.missing)).toExist()
      yield* play.expect(Locator.inside(issue, Locator.attr("data-slot", "select-value"))).toHaveText("SHOP-101")
      yield* play.expect(assign).toBeEnabled()
      yield* play.click(Locator.inside(dialog, HtmlLocator.role("button", { name: labelsHu.dialog.cancel })))
      play.root.setProps(screenProps({ result: missingResult(1) }))
      yield* play.expect(dialog).toBeAbsent()
      expect(play.root.emitted).toStrictEqual([
        SubmissionsScreenEvents.RequestedAssign({
          attempt: 1,
          submissionId: "sub-1",
          assignment: { issueKey: "SHOP-101" }
        })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("keeps the dialog and choices on a failed result, retries, retranslates the notice and closes on cancel", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(ScreenHarness, screenProps())
      yield* play.click(
        HtmlLocator.role("button", {
          name: "Hozzárendelés: Kosár"
        })
      )
      const dialogHu = HtmlLocator.role("dialog", {
        name: labelsHu.dialog.title
      })
      const issueHu = Locator.inside(
        dialogHu,
        HtmlLocator.role("combobox", {
          name: labelsHu.dialog.issue
        })
      )
      yield* play.click(issueHu)
      yield* play.click(HtmlLocator.role("option", { name: "SHOP-101" }))
      yield* play.click(
        Locator.inside(
          dialogHu,
          HtmlLocator.role("button", {
            name: labelsHu.dialog.assign
          })
        )
      )
      play.root.setProps(
        screenProps({
          result: failedResult(1)
        })
      )
      const toast = Locator.attr("data-slot", "toast")
      yield* play.expect(dialogHu).toExist()
      yield* play
        .expect(
          Locator.inside(
            issueHu,
            Locator.attr("data-slot", "select-value")
          )
        )
        .toHaveText("SHOP-101")
      yield* play
        .expect(
          Locator.inside(
            Locator.inside(
              dialogHu,
              HtmlLocator.role("combobox", {
                name: labelsHu.dialog.session
              })
            ),
            Locator.attr("data-slot", "select-value")
          )
        )
        .toHaveText(labelsHu.dialog.unset)
      yield* play.expect(issueHu).toBeEnabled()
      yield* play.expect(toast).toHaveAttribute("data-type", "error")
      yield* play
        .expect(
          HtmlLocator.role("group", {
            name: labelsHu.dialog.toast.error
          })
        )
        .toHaveText(labelsHu.dialog.failed)

      play.root.setProps(
        screenProps({
          labels: labelsEn,
          english: true,
          result: failedResult(1)
        })
      )
      const dialogEn = HtmlLocator.role("dialog", {
        name: labelsEn.dialog.title
      })
      const issueEn = Locator.inside(
        dialogEn,
        HtmlLocator.role("combobox", {
          name: labelsEn.dialog.issue
        })
      )
      const saveEn = Locator.inside(
        dialogEn,
        HtmlLocator.role("button", {
          name: labelsEn.dialog.assign
        })
      )
      yield* play.expect(dialogEn).toExist()
      yield* play
        .expect(Locator.attr("data-slot", "dialog-description"))
        .toHaveText(descriptionEn("Kosár"))
      yield* play
        .expect(
          Locator.inside(
            issueEn,
            Locator.attr("data-slot", "select-value")
          )
        )
        .toHaveText("SHOP-101")
      yield* play
        .expect(
          HtmlLocator.role("group", {
            name: labelsEn.dialog.toast.error
          })
        )
        .toHaveText(labelsEn.dialog.failed)
      yield* play.expect(toast).toHaveCount(1)

      yield* play.click(saveEn)
      play.root.setProps(
        screenProps({
          labels: labelsEn,
          english: true,
          result: missingResult(2)
        })
      )
      yield* play.expect(dialogEn).toExist()
      yield* play
        .expect(
          Locator.inside(
            issueEn,
            Locator.attr("data-slot", "select-value")
          )
        )
        .toHaveText("SHOP-101")
      yield* play.expect(toast).toHaveCount(2)
      yield* play.expect(Locator.text(labelsEn.dialog.failed)).toExist()
      yield* play.expect(Locator.text(labelsEn.dialog.missing)).toExist()
      expect(play.root.emitted).toStrictEqual([
        SubmissionsScreenEvents.RequestedAssign({
          attempt: 1,
          submissionId: "sub-1",
          assignment: { issueKey: "SHOP-101" }
        }),
        SubmissionsScreenEvents.RequestedAssign({
          attempt: 2,
          submissionId: "sub-1",
          assignment: { issueKey: "SHOP-101" }
        })
      ])

      yield* play.click(
        Locator.inside(
          dialogEn,
          HtmlLocator.role("button", {
            name: labelsEn.dialog.cancel
          })
        )
      )
      yield* play.expect(dialogEn).toBeAbsent()
      expect(play.root.emitted).toStrictEqual([
        SubmissionsScreenEvents.RequestedAssign({
          attempt: 1,
          submissionId: "sub-1",
          assignment: { issueKey: "SHOP-101" }
        }),
        SubmissionsScreenEvents.RequestedAssign({
          attempt: 2,
          submissionId: "sub-1",
          assignment: { issueKey: "SHOP-101" }
        })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))
})
