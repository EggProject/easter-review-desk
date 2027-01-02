import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { createTranslations } from "@easter-review-desk/i18n/runtime"
import { config } from "@easter-review-desk/review-state/config"
import { waitingLabel } from "@easter-review-desk/review-state/lib/review-logic"
import { SubmissionsScreen, type SubmissionsScreenLabels } from "@easter-review-desk/screen-submissions/submissions"
import type { TFunction } from "@easter-review-desk/translations/translations"
import { AssignmentOutcome, AssignmentResult, AssignmentTarget } from "@easter-review-desk/ui-assign-dialog/assign-dialog"
import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { BrowserHost, Html } from "effect/ui/html"
import { deskComparison } from "./desk-samples.ts"
import { deskSettings, type DeskSettings } from "./desk-settings.ts"
import { reviewExampleNow } from "./review-decisions.ts"

function submissionLabels(translate: TFunction<"web">): SubmissionsScreenLabels {
  return {
    title: translate("navigation.submissions"),
    unassigned: translate("submissions.unassigned"),
    assigned: translate("submissions.assigned"),
    empty: translate("submissions.empty"),
    dialog: {
      title: translate("navigation.submission.title"),
      session: translate("navigation.session"),
      issue: translate("navigation.issue"),
      unset: translate("navigation.submission.unset"),
      cancel: translate("navigation.submission.cancel"),
      assign: translate("navigation.submission.assign"),
      assigned: translate("navigation.submission.assigned"),
      missing: translate("navigation.submission.missing"),
      failed: translate("navigation.submission.failed"),
      toast: {
        region: translate("ui.notifications"),
        info: translate("ui.notification"),
        error: translate("ui.error"),
        close: translate("ui.closeToast"),
      },
    },
  }
}

const SubmissionMessage = UiSchema.TaggedEnum({
  Assigned: { attempt: Schema.Int, id: Schema.String, target: AssignmentTarget },
})

export function submissionsView(translate: TFunction<"web">, settings: DeskSettings) {
  const labels = submissionLabels(translate)
  const sessions = deskComparison.sessions.map(entry => entry.id)
  const issues = deskComparison.issues.map(entry => entry.key)
  return Html.component({
    name: "SubmissionsExample",
    props: Schema.Struct({ active: Schema.Boolean }),
    restore: false,
    model: Schema.Struct({ result: Schema.optional(AssignmentResult) }),
    message: SubmissionMessage,
  }).make({
    init: () => ({}),
    update: {
      Assigned: ($, { attempt, id, target }) => {
        const exists = deskComparison.submissions.some(item => item.id === id)
        return $.evolve({
          result: {
            submissionId: id,
            attempt,
            outcome: exists ? AssignmentOutcome.Assigned(target) : AssignmentOutcome.Missing(),
          },
        })
      },
    },
    view: (h, model) => SubmissionsScreen(h, {
      // The request confirms the assignment. The next live snapshot updates both groups.
      submissions: deskComparison.submissions,
      sessions, issues, labels,
      formatCount: total => translate("number", { value: total }),
      formatSent: item => translate("navigation.submission.sent", {
        time: waitingLabel(item.sentAt, reviewExampleNow, translate),
      }).replace(/<\/?part>/gu, ""),
      formatImageAlt: (pageTitle, number) => translate("navigation.submission.image", { pageTitle, number }),
      formatAssignPage: pageTitle => translate("navigation.submission.assignPage", { pageTitle }),
      formatDescription: pageTitle => translate("navigation.submission.description", { pageTitle }),
      select: { ...settings.popup, ...settings.select },
      active: h.props.active,
      notificationsKeyCode: config.keys.notifications,
      result: model.result,
      onEmit: {
        RequestedAssign: ({ attempt, submissionId, assignment }) =>
          SubmissionMessage.Assigned({ attempt, id: submissionId, target: assignment }),
      },
    }),
  })
}

export async function submissionsExample(language: Language, root: HTMLElement) {
  const translate = (await createTranslations(language)).getFixedT(language, "web")
  return BrowserHost.mount(submissionsView(translate, await deskSettings(root)), { active: true }, root)
}
