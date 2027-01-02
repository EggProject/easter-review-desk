import {
  Panel, PanelDraft, type PanelImages, PanelProps,
} from "@easter-review-desk/extension-panel/panel"
import { SubmitFeedbackChoiceError, SubmitFeedbackStatus } from "@easter-review-desk/extension-submit-feedback/submit-feedback"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { OpenSettingsPage, SettingsMessage } from "./extension-settings.ts"
import { panelLabels } from "./extension-screens-labels.ts"
import { choices, exampleMark, panelState, submissionsUrl } from "./extension-screens-samples.ts"

export async function panelSample(language: Language, images: PanelImages) {
  const { tab, needsReload, sending, missingAddress } = panelState()
  const { labels, mark, missingDeskAddress } = await panelLabels(language)
  return {
    labels, images, choices, tab, settingsFailed: false,
    ...(missingAddress ? {
      choicesError: SubmitFeedbackChoiceError.MissingDeskAddress({ message: missingDeskAddress }),
    } : {}),
    draft: {
      marks: [{ item: exampleMark(), labels: mark }],
      sessionId: "", issueKey: "", picking: false, changingMode: false,
      needsReload, sending, capturing: false,
    },
  } satisfies PanelProps
}

export const PanelExample = Html.component({
  name: "PanelExample",
  props: PanelProps,
  model: Schema.Struct({ draft: PanelDraft, settingsFailed: Schema.Boolean }),
  message: SettingsMessage,
}).make({
  init: $ => {
    if (!$.props.draft) throw new Error("A panel sample needs a draft")
    return { draft: $.props.draft, settingsFailed: false }
  },
  update: {
    Requested: ($, { event }) => {
      const { draft } = $.model
      switch (event._tag) {
        case "RequestedTogglePicking":
          return $.evolve({ draft: { ...draft, picking: !draft.picking } })
        case "RequestedReload":
          return $.evolve({ draft: { ...draft, needsReload: false } })
        case "RequestedColorChange":
        case "RequestedNoteChange": {
          const change = event._tag === "RequestedColorChange" ? { color: event.color } : { note: event.note }
          const marks = draft.marks.map(mark => mark.item.mark.id === event.id
            ? { ...mark, item: { ...mark.item, ...change } }
            : mark)
          return $.evolve({ draft: { ...draft, marks } })
        }
        case "RequestedRemove":
          return $.evolve({ draft: { ...draft, marks: draft.marks.filter(mark => mark.item.mark.id !== event.id) } })
        case "RequestedSessionChange":
          return $.evolve({ draft: { ...draft, sessionId: event.sessionId } })
        case "RequestedIssueChange":
          return $.evolve({ draft: { ...draft, issueKey: event.issueKey } })
        case "RequestedSubmit":
          return $.evolve({ draft: { ...draft, marks: [], status: SubmitFeedbackStatus.Success({ submissionsUrl }) } })
        case "RequestedOpenSettings":
          return $.run(OpenSettingsPage.make())
      }
    },
    SucceededOpenSettingsPage: $ => $.model,
    FailedOpenSettingsPage: $ => $.evolve({ settingsFailed: true }),
  },
  view: (h, model) => Panel(h, {
    props: { ...h.props, ...model },
    onEmit: event => SettingsMessage.Requested({ event }),
  }),
})
