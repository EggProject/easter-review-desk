import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"

/**
 * The shared value of a `ReviewDraftProvider`: the option the reviewer picked
 * on the decision panel, or `null` while none is picked, and whether the
 * option group owns keyboard focus.
 */
export const ReviewDraftState = Schema.Struct({
  optionId: Schema.NullOr(Schema.String),
  optionFocused: Schema.Boolean
})
export type ReviewDraftState = typeof ReviewDraftState.Type

/**
 * Props of a `ReviewDraftProvider`. When `optionId` is given, the provider is
 * controlled: the parent owns the selected option, the shared value comes from
 * the prop, and picking or clearing still reports `ChangedOption`.
 */
export const ReviewDraftProviderProps = Schema.Struct({
  optionId: Schema.optional(Schema.NullOr(Schema.String))
})
export type ReviewDraftProviderProps = typeof ReviewDraftProviderProps.Type

/**
 * Events the provider reports to its parent: the selected option changed to
 * the given id, or to `null` when the selection was cleared.
 */
export const ReviewDraftProviderEvents = UiSchema.TaggedEnum({
  ChangedOption: { optionId: Schema.NullOr(Schema.String) }
})
export type ReviewDraftProviderEvents = typeof ReviewDraftProviderEvents.Type

/**
 * Messages a reader sends to the provider with `$.send`.
 */
export const ReviewDraftProviderMessage = UiSchema.TaggedEnum({
  SelectedOption: { optionId: Schema.String },
  ChangedOptionFocus: { focused: Schema.Boolean },
  ClearedOption: {}
})
export type ReviewDraftProviderMessage = typeof ReviewDraftProviderMessage.Type

export const ReviewDraftProvider = Html.component({
  name: "ReviewDraftProvider",
  props: ReviewDraftProviderProps,
  model: ReviewDraftState,
  message: ReviewDraftProviderMessage,
  events: ReviewDraftProviderEvents,
  shares: {
    value: ({ model, props }): ReviewDraftState => ({
      optionId: props.optionId === undefined ? model.optionId : props.optionId,
      optionFocused: model.optionFocused
    }),
    schema: ReviewDraftState,
    receives: ["SelectedOption", "ClearedOption", "ChangedOptionFocus"]
  },
  // After Back, start with no selected option rather than restore a draft the
  // reviewer already left.
  restore: false
}).make({
  init: ($) => ({ optionId: $.props.optionId ?? null, optionFocused: false }),
  update: {
    ChangedOptionFocus: ($, { focused }) =>
      $.model.optionFocused === focused ? $.model : $.evolve({ optionFocused: focused }),
    SelectedOption: ($, { optionId }) => {
      const current = $.props.optionId === undefined
        ? $.model.optionId
        : $.props.optionId
      if (current === optionId) return $.model
      const step = $.props.optionId === undefined
        ? $.evolve({ optionId })
        : $.set($.model)
      return step.emit(ReviewDraftProviderEvents.ChangedOption({ optionId }))
    },
    ClearedOption: ($) => {
      const current = $.props.optionId === undefined
        ? $.model.optionId
        : $.props.optionId
      if (current === null) return $.model
      const step = $.props.optionId === undefined
        ? $.evolve({ optionId: null })
        : $.set($.model)
      return step.emit(ReviewDraftProviderEvents.ChangedOption({ optionId: null }))
    }
  }
})

/**
 * Reads the nearest `ReviewDraftProvider` inside a component view that
 * declares `reads: { reviewDraft: ReviewDraftProvider }`. Send changes with
 * `$.send(ReviewDraftProvider, ReviewDraftProviderMessage.SelectedOption(...))`
 * or `ClearedOption()` from an update.
 */
export const useReviewDraft = (
  h: { readonly reads: { readonly reviewDraft: ReviewDraftState } }
): ReviewDraftState => h.reads.reviewDraft
