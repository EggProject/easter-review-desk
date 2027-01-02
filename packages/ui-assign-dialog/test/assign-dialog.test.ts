import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { TestClock } from "effect/testing"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import type { Submission } from "@easter-review-desk/domain-schemas/submission"
import {
  AssignDialog,
  AssignDialogEvents,
  AssignmentOutcome,
  AssignmentResult
} from "../src/assign-dialog.ts"
import type {
  AssignDialogLabels,
  AssignDialogProps
} from "../src/assign-dialog.ts"

const submission: Submission = {
  id: "sub-1",
  pageUrl: "https://shop.example/kosar",
  pageTitle: "Kosár",
  sentAt: "2026-01-01T00:00:00.000Z",
  marks: [
    {
      picture: {
        src: "data:image/png;base64,AA==",
        width: 390,
        height: 844,
        x: 0.1,
        y: 0.2,
        w: 0.3,
        h: 0.4
      },
      note: "A termék ára nehezen olvasható."
    }
  ]
}

const otherSubmission: Submission = {
  ...submission,
  id: "sub-2",
  pageTitle: "Pénztár",
  pageUrl: "https://shop.example/penztar"
}

const descriptionHu =
  "Beküldés: Kosár. Válassz munkamenetet, issue-t vagy mindkettőt. Az egyik is elég."

const labelsHu: AssignDialogLabels = {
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

const labelsEn: AssignDialogLabels = {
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

interface PropsOverrides {
  readonly open?: boolean
  readonly submission?: Submission
  readonly description?: string
  readonly sessions?: ReadonlyArray<string>
  readonly issues?: ReadonlyArray<string>
  readonly labels?: AssignDialogLabels
  readonly result?: AssignmentResult
}

const makeProps = (
  overrides: PropsOverrides = {}
): AssignDialogProps => ({
  open: overrides.open ?? true,
  submission: overrides.submission ?? submission,
  description: overrides.description ?? descriptionHu,
  sessions: overrides.sessions ?? ["s-w27", "none"],
  issues: overrides.issues ?? ["SHOP-101", "none"],
  labels: overrides.labels ?? labelsHu,
  ...(overrides.result === undefined
    ? {}
    : { result: overrides.result })
})

const assignedResult = (
  attempt: number,
  sessionId?: string,
  issueKey?: string
): AssignmentResult => ({
  attempt,
  submissionId: submission.id,
  outcome: AssignmentOutcome.Assigned({
    ...(sessionId === undefined ? {} : { sessionId }),
    ...(issueKey === undefined ? {} : { issueKey })
  })
})

const missingResult = (attempt: number): AssignmentResult => ({
  attempt,
  submissionId: submission.id,
  outcome: AssignmentOutcome.Missing()
})

const failedResult = (attempt: number): AssignmentResult => ({
  attempt,
  submissionId: submission.id,
  outcome: AssignmentOutcome.Failed()
})

describe("AssignDialog", () => {
  it.effect("renders the open dialog with its fields, choices and disabled save state", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(AssignDialog, makeProps())
      const dialog = HtmlLocator.role("dialog", { name: labelsHu.title })
      const session = HtmlLocator.role("combobox", {
        name: labelsHu.session
      })
      const issue = HtmlLocator.role("combobox", { name: labelsHu.issue })
      const sessionValue = Locator.inside(
        session,
        Locator.attr("data-slot", "select-value")
      )
      const issueValue = Locator.inside(
        issue,
        Locator.attr("data-slot", "select-value")
      )
      const save = HtmlLocator.role("button", { name: labelsHu.assign })
      const cancel = HtmlLocator.role("button", { name: labelsHu.cancel })

      yield* play
        .expect(dialog).toExist()
      yield* play
        .expect(
          HtmlLocator.role("heading", {
            name: labelsHu.title,
            level: 2
          })
        ).toExist()
      yield* play
        .expect(Locator.attr("data-slot", "dialog-overlay")).toExist()
      yield* play
        .expect(Locator.attr("data-slot", "dialog-content")).toExist()
      yield* play
        .expect(Locator.attr("data-slot", "dialog-header")).toExist()
      yield* play
        .expect(Locator.attr("data-slot", "dialog-description"))
        .toHaveText(descriptionHu)
      yield* play
        .expect(Locator.attr("data-slot", "dialog-footer")).toExist()
      yield* play
        .expect(Locator.attr("data-slot", "dialog-close")).toBeAbsent()
      yield* play
        .expect(Locator.attr("data-slot", "field")).toHaveCount(2)
      yield* play
        .expect(Locator.attr("data-slot", "field-label")).toHaveCount(2)
      yield* play
        .expect(Locator.attr("for", "assign-dialog-session")).toHaveText(
          labelsHu.session
        )
      yield* play
        .expect(Locator.attr("for", "assign-dialog-issue")).toHaveText(
          labelsHu.issue
        )
      yield* play
        .expect(sessionValue).toHaveText(labelsHu.unset)
      yield* play
        .expect(issueValue).toHaveText(labelsHu.unset)
      yield* play
        .expect(Locator.attr("data-placeholder")).toBeAbsent()
      yield* play
        .expect(session).toHaveAttributes({
          id: "assign-dialog-session",
          role: "combobox",
          "aria-expanded": "false"
        })
      yield* play
        .expect(issue).toHaveAttributes({
          id: "assign-dialog-issue",
          role: "combobox",
          "aria-expanded": "false"
        })
      yield* play
        .expect(save).toBeDisabled()
      yield* play
        .expect(cancel).toBeEnabled()
      yield* play
        .expect(Locator.attr("data-slot", "toaster")).toHaveAttributes({
          role: "region",
          "aria-label": labelsHu.toast.region
        })
      yield* play
        .expect(Locator.attr("data-slot", "toast")).toBeAbsent()
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("offers the unset option first and distinguishes a target named none from unset", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(AssignDialog, makeProps())
      const session = HtmlLocator.role("combobox", {
        name: labelsHu.session
      })
      const issue = HtmlLocator.role("combobox", { name: labelsHu.issue })
      const sessionValue = Locator.inside(
        session,
        Locator.attr("data-slot", "select-value")
      )
      const issueValue = Locator.inside(
        issue,
        Locator.attr("data-slot", "select-value")
      )
      const save = HtmlLocator.role("button", { name: labelsHu.assign })

      yield* play.click(session)
      yield* play.expect(session).toHaveAttribute("aria-expanded", "true")
      yield* play.expect(HtmlLocator.role("option")).toHaveCount(3)
      yield* play
        .expect(
          Locator.inside(
            Locator.inside(
              Locator.and(Locator.attr("data-slot", "select-content"), Locator.attr("data-open")),
              Locator.attr("data-slot", "select-group")
            ),
            HtmlLocator.role("option")
          )
        )
        .toHaveCount(3)
      yield* play.click(HtmlLocator.role("option", { name: "none" }))
      yield* play.expect(sessionValue).toHaveText("none")
      yield* play.expect(issueValue).toHaveText(labelsHu.unset)
      yield* play.expect(session).toHaveAttribute("aria-expanded", "false")

      yield* play.click(issue)
      yield* play.click(HtmlLocator.role("option", { name: "SHOP-101" }))
      yield* play.expect(sessionValue).toHaveText("none")
      yield* play.expect(issueValue).toHaveText("SHOP-101")
      yield* play.expect(save).toBeEnabled()
      yield* play.click(save)

      expect(play.root.emitted).toStrictEqual([
        AssignDialogEvents.RequestedAssign({
          attempt: 1,
          submissionId: "sub-1",
          assignment: { sessionId: "none", issueKey: "SHOP-101" }
        })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("picks options with the keyboard and closes a select with Escape", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(AssignDialog, makeProps())
      const session = HtmlLocator.role("combobox", {
        name: labelsHu.session
      })
      const sessionValue = Locator.inside(
        session,
        Locator.attr("data-slot", "select-value")
      )
      const issue = HtmlLocator.role("combobox", { name: labelsHu.issue })
      const issueValue = Locator.inside(
        issue,
        Locator.attr("data-slot", "select-value")
      )
      const content = Locator.and(Locator.attr("data-slot", "select-content"), Locator.attr("data-open"))

      yield* play.keydown(session, "ArrowDown")
      yield* play.expect(session).toHaveAttribute("aria-expanded", "true")
      yield* play.expect(
        HtmlLocator.role("option", { name: labelsHu.unset })
      ).toHaveAttribute("data-highlighted")
      yield* play.keydown(content, "ArrowDown")
      yield* play.expect(
        HtmlLocator.role("option", { name: "s-w27" })
      ).toHaveAttribute("data-highlighted")
      yield* play.keydown(content, "Enter")
      yield* play.expect(sessionValue).toHaveText("s-w27")
      yield* play.expect(issueValue).toHaveText(labelsHu.unset)
      yield* play.expect(session).toHaveAttribute("aria-expanded", "false")

      yield* play.keydown(session, "ArrowDown")
      yield* play.keydown(content, "Escape")
      yield* play.expect(session).toHaveAttribute("aria-expanded", "false")
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("locks every control while pending, ignores closing and emits the exact chosen target once", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(AssignDialog, makeProps())
      const session = HtmlLocator.role("combobox", {
        name: labelsHu.session
      })
      const issue = HtmlLocator.role("combobox", { name: labelsHu.issue })
      const save = HtmlLocator.role("button", { name: labelsHu.assign })
      const cancel = HtmlLocator.role("button", { name: labelsHu.cancel })

      yield* play.click(session)
      yield* play.click(HtmlLocator.role("option", { name: "s-w27" }))
      yield* play.click(issue)
      yield* play.click(HtmlLocator.role("option", { name: "SHOP-101" }))
      yield* play.click(save)

      yield* play.expect(session).toBeDisabled()
      yield* play.expect(issue).toBeDisabled()
      yield* play.expect(save).toBeDisabled()
      yield* play.expect(cancel).toBeDisabled()
      yield* play.expect(Locator.attr("data-slot", "field")).toHaveCount(2)
      yield* play.click(Locator.attr("data-dialog-backdrop"))
      yield* play.expect(
        HtmlLocator.role("dialog", { name: labelsHu.title })
      ).toExist()
      expect(play.root.emitted).toStrictEqual([
        AssignDialogEvents.RequestedAssign({
          attempt: 1,
          submissionId: "sub-1",
          assignment: { sessionId: "s-w27", issueKey: "SHOP-101" }
        })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("keeps a second submission locked when the previous assignment returns late", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(AssignDialog, makeProps())
      const issue = HtmlLocator.role("combobox", { name: labelsHu.issue })
      const save = HtmlLocator.role("button", { name: labelsHu.assign })
      const dialog = HtmlLocator.role("dialog", { name: labelsHu.title })
      const second = { ...submission, id: "sub-2" }
      yield* play.click(issue)
      yield* play.click(HtmlLocator.role("option", { name: "SHOP-101" }))
      yield* play.click(save)
      play.root.setProps(makeProps({ submission: second }))
      yield* play.click(issue)
      yield* play.click(HtmlLocator.role("option", { name: "SHOP-101" }))
      yield* play.click(save)
      play.root.setProps(makeProps({ submission: second, result: assignedResult(1, undefined, "SHOP-101") }))
      yield* play.expect(dialog).toExist()
      yield* play.expect(issue).toBeDisabled()
      yield* play.expect(save).toBeDisabled()
      yield* play.expect(Locator.text(labelsHu.assigned)).toExist()
      expect(play.root.emitted.map(event => event._tag)).toEqual(["RequestedAssign", "RequestedAssign"])
      play.root.setProps(makeProps({ submission: second, result: { ...failedResult(2), submissionId: second.id } }))
      yield* play.expect(save).toBeEnabled()
      yield* play.expect(Locator.inside(dialog, HtmlLocator.role("group", { name: labelsHu.toast.error })))
        .toHaveText(labelsHu.failed)
      yield* TestClock.adjust("4 seconds")
      yield* play.expect(Locator.attr("data-slot", "toast")).toBeAbsent()
      yield* play.expect(dialog).toExist()
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("distinguishes successive requests for the same submission", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(AssignDialog, makeProps())
      const issue = HtmlLocator.role("combobox", { name: labelsHu.issue })
      const save = HtmlLocator.role("button", { name: labelsHu.assign })
      for (const open of [false, true]) {
        if (open) {
          play.root.setProps(makeProps({ open: false }))
          yield* play.expect(issue).toBeAbsent()
          play.root.setProps(makeProps())
        }
        yield* play.click(issue)
        yield* play.click(HtmlLocator.role("option", { name: "SHOP-101" }))
        yield* play.click(save)
      }
      play.root.setProps(makeProps({ result: assignedResult(1, undefined, "SHOP-101") }))
      yield* play.expect(save).toBeDisabled()
      yield* play.expect(Locator.text(labelsHu.assigned)).toExist()
      play.root.setProps(makeProps({ result: failedResult(2) }))
      yield* play.expect(save).toBeEnabled()
      yield* play.expect(Locator.text(labelsHu.failed)).toExist()
      expect(play.root.emitted.map(event => event._tag)).toEqual(["RequestedAssign", "RequestedAssign"])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("counts only visible reading time while the user is away or interacting with a notice", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(AssignDialog, makeProps())
      const notice = Locator.attr("data-slot", "toast")
      const close = HtmlLocator.role("button", { name: labelsHu.toast.close })
      yield* play.click(HtmlLocator.role("combobox", { name: labelsHu.issue }))
      yield* play.click(HtmlLocator.role("option", { name: "SHOP-101" }))
      yield* play.click(HtmlLocator.role("button", { name: labelsHu.assign }))
      play.root.setProps(makeProps({ result: failedResult(1) }))
      yield* play.expect(notice).toExist()
      yield* TestClock.adjust("1 second")
      yield* TestHost.setVisible(false)
      yield* play.expect(notice).toExist()
      yield* TestClock.adjust("5 seconds")
      yield* play.expect(notice).toExist()
      yield* TestHost.setVisible(true)
      yield* play.focus(close)
      yield* TestClock.adjust("5 seconds")
      yield* play.expect(close).toBeFocused()
      yield* play.blur(close)
      yield* TestClock.adjust("2 seconds")
      yield* play.expect(notice).toExist()
      yield* TestClock.adjust("1 second")
      yield* play.expect(notice).toBeAbsent()
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("shows the success notice, closes on the assigned result and keeps the notice after closing", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(AssignDialog, makeProps())
      const issue = HtmlLocator.role("combobox", { name: labelsHu.issue })
      const save = HtmlLocator.role("button", { name: labelsHu.assign })
      const dialog = HtmlLocator.role("dialog", { name: labelsHu.title })
      const infoToast = HtmlLocator.role("group", {
        name: labelsHu.toast.info
      })
      const toast = Locator.attr("data-slot", "toast")

      yield* play.click(issue)
      yield* play.click(HtmlLocator.role("option", { name: "SHOP-101" }))
      yield* play.click(save)
      play.root.setProps(
        makeProps({ result: assignedResult(1, undefined, "SHOP-101") })
      )

      yield* play.expect(toast).toExist()
      yield* play.expect(toast).toHaveAttribute("data-type", "info")
      yield* play.expect(infoToast).toHaveText(
        labelsHu.assigned + "SHOP-101"
      )
      expect(play.root.emitted).toStrictEqual([
        AssignDialogEvents.RequestedAssign({
          attempt: 1,
          submissionId: "sub-1",
          assignment: { issueKey: "SHOP-101" }
        }),
        AssignDialogEvents.Closed({ assigned: true })
      ])

      play.root.setProps(
        makeProps({
          open: false,
          result: assignedResult(1, undefined, "SHOP-101")
        })
      )
      yield* play.expect(dialog).toBeAbsent()
      yield* play.expect(toast).toExist()
      yield* play.expect(infoToast).toHaveText(
        labelsHu.assigned + "SHOP-101"
      )

      yield* play.click(
        HtmlLocator.role("button", { name: labelsHu.toast.close })
      )
      yield* play.expect(toast).toBeAbsent()
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("keeps the dialog and choices on a missing and a failed result, retries and retranslates notices", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(AssignDialog, makeProps())
      const session = HtmlLocator.role("combobox", {
        name: labelsHu.session
      })
      const issue = HtmlLocator.role("combobox", { name: labelsHu.issue })
      const sessionValue = Locator.inside(
        session,
        Locator.attr("data-slot", "select-value")
      )
      const issueValue = Locator.inside(
        issue,
        Locator.attr("data-slot", "select-value")
      )
      const save = HtmlLocator.role("button", { name: labelsHu.assign })
      const toast = Locator.attr("data-slot", "toast")

      yield* play.click(session)
      yield* play.click(HtmlLocator.role("option", { name: "s-w27" }))
      yield* play.click(issue)
      yield* play.click(HtmlLocator.role("option", { name: "SHOP-101" }))
      yield* play.click(save)
      play.root.setProps(makeProps({ result: missingResult(1) }))

      yield* play.expect(
        HtmlLocator.role("dialog", { name: labelsHu.title })
      ).toExist()
      yield* play.expect(sessionValue).toHaveText("s-w27")
      yield* play.expect(issueValue).toHaveText("SHOP-101")
      yield* play.expect(session).toBeEnabled()
      yield* play.expect(issue).toBeEnabled()
      yield* play.expect(save).toBeEnabled()
      yield* play.expect(toast).toHaveAttribute("data-type", "error")
      yield* play
        .expect(HtmlLocator.role("group", { name: labelsHu.toast.error }))
        .toHaveText(labelsHu.missing)
      yield* play.expect(Locator.attr("data-slot", "toast-description"))
        .toBeAbsent()
      expect(play.root.emitted).toStrictEqual([
        AssignDialogEvents.RequestedAssign({
          attempt: 1,
          submissionId: "sub-1",
          assignment: { sessionId: "s-w27", issueKey: "SHOP-101" }
        })
      ])

      play.root.setProps(
        makeProps({
          labels: labelsEn,
          description: "Submission: Kosár. Choose a session, an issue or both. One is enough.",
          result: missingResult(1)
        })
      )
      yield* play
        .expect(HtmlLocator.role("group", { name: labelsEn.toast.error }))
        .toHaveText(labelsEn.missing)
      yield* play
        .expect(HtmlLocator.role("dialog", { name: labelsEn.title }))
        .toExist()

      yield* play.click(HtmlLocator.role("button", { name: labelsEn.assign }))
      play.root.setProps(
        makeProps({
          labels: labelsEn,
          description: "Submission: Kosár. Choose a session, an issue or both. One is enough.",
          result: failedResult(2)
        })
      )
      yield* play.expect(Locator.attr("data-slot", "toast")).toHaveCount(2)
      yield* play.expect(Locator.text(labelsEn.missing)).toExist()
      yield* play.expect(Locator.text(labelsEn.failed)).toExist()
      expect(play.root.emitted).toStrictEqual([
        AssignDialogEvents.RequestedAssign({
          attempt: 1,
          submissionId: "sub-1",
          assignment: { sessionId: "s-w27", issueKey: "SHOP-101" }
        }),
        AssignDialogEvents.RequestedAssign({
          attempt: 2,
          submissionId: "sub-1",
          assignment: { sessionId: "s-w27", issueKey: "SHOP-101" }
        })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("emits Closed without assignment on cancel or an accepted backdrop press", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(AssignDialog, makeProps())
      const cancel = HtmlLocator.role("button", { name: labelsHu.cancel })

      yield* play.click(cancel)
      yield* play.click(Locator.attr("data-dialog-backdrop"))

      expect(play.root.emitted).toStrictEqual([
        AssignDialogEvents.Closed({ assigned: false }),
        AssignDialogEvents.Closed({ assigned: false })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("retains an open selection across label changes and resets it when reopened for another submission", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(AssignDialog, makeProps())
      const session = HtmlLocator.role("combobox", {
        name: labelsHu.session
      })
      const dialog = HtmlLocator.role("dialog", { name: labelsHu.title })

      yield* play.click(session)
      yield* play.click(HtmlLocator.role("option", { name: "s-w27" }))
      play.root.setProps(
        makeProps({
          labels: labelsEn,
          description: "Submission: Kosár. Choose a session, an issue or both. One is enough."
        })
      )
      yield* play
        .expect(HtmlLocator.role("dialog", { name: labelsEn.title }))
        .toExist()
      const translatedSession = HtmlLocator.role("combobox", {
        name: labelsEn.session
      })
      const translatedIssue = HtmlLocator.role("combobox", {
        name: labelsEn.issue
      })
      yield* play
        .expect(
          Locator.inside(
            translatedSession,
            Locator.attr("data-slot", "select-value")
          )
        )
        .toHaveText("s-w27")
      yield* play
        .expect(
          Locator.inside(
            translatedIssue,
            Locator.attr("data-slot", "select-value")
          )
        )
        .toHaveText(labelsEn.unset)

      play.root.setProps(
        makeProps({
          open: false,
          labels: labelsEn,
          description: "Submission: Kosár. Choose a session, an issue or both. One is enough."
        })
      )
      yield* play.expect(dialog).toBeAbsent()
      play.root.setProps(
        makeProps({
          submission: otherSubmission,
          labels: labelsEn,
          description: "Submission: Pénztár. Choose a session, an issue or both. One is enough.",
          sessions: ["s-w28"],
          issues: ["SHOP-102"]
        })
      )
      yield* play.expect(
        HtmlLocator.role("dialog", { name: labelsEn.title })
      ).toExist()
      yield* play
        .expect(Locator.attr("data-slot", "dialog-description"))
        .toHaveText(
          "Submission: Pénztár. Choose a session, an issue or both. One is enough."
        )
      yield* play
        .expect(
          Locator.inside(
            translatedSession,
            Locator.attr("data-slot", "select-value")
          )
        )
        .toHaveText(labelsEn.unset)
      yield* play
        .expect(
          Locator.inside(
            translatedIssue,
            Locator.attr("data-slot", "select-value")
          )
        )
        .toHaveText(labelsEn.unset)
      yield* play.click(translatedSession)
      yield* play.expect(HtmlLocator.role("option")).toHaveCount(2)
      yield* play.click(HtmlLocator.role("option", { name: "s-w28" }))
      yield* play
        .expect(
          Locator.inside(
            translatedSession,
            Locator.attr("data-slot", "select-value")
          )
        )
        .toHaveText("s-w28")
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))
})
