import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { createTranslations } from "@easter-review-desk/i18n/runtime"
import { config } from "@easter-review-desk/review-state/config"
import { createBatchScreen, BatchScreenEvents } from "@easter-review-desk/screen-batch/batch"
import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { BrowserHost, Html, HtmlSubscription } from "effect/ui/html"
import { batchScreenText } from "./review-batches-labels.ts"
import { batchComparison } from "./review-batches-samples.ts"
import { Comparison, comparison, comparisonOptions } from "./review-comparison.ts"

const BatchExampleMessage = UiSchema.TaggedEnum({
  Ready: {},
  ChangedWide: { wide: Schema.Boolean },
  Requested: { action: BatchScreenEvents },
})

export async function batchExample(language: Language, root: HTMLElement) {
  const sample = await comparison(language, root, "batch")
  const translate = (await createTranslations(language)).getFixedT(language, "web")
  const text = batchScreenText(translate, batchComparison)
  const BatchScreen = createBatchScreen(() => root.ownerDocument.activeElement)
  const BatchExample = Html.component({
    name: "BatchExample",
    props: Comparison,
    model: Schema.Struct({ wide: Schema.Boolean, ready: Schema.Boolean }),
    message: BatchExampleMessage,
    events: BatchScreenEvents,
  }).make({
    init: $ => ({ wide: $.props.initialWide, ready: $.props.initiallyReady }),
    update: {
      Ready: $ => $.evolve({ ready: true }),
      ChangedWide: ($, { wide }) => $.evolve({ wide }),
      Requested: ($, { action }) => $.emit(action),
    },
    subscriptions: ({ props, model }) => [
      ...(model.ready ? [] : [
        HtmlSubscription.onCustomEvent("splash-removed", () => BatchExampleMessage.Ready()),
      ]),
      HtmlSubscription.onMediaQuery(props.settings.wideQuery, wide => BatchExampleMessage.ChangedWide({ wide })),
    ],
    view: (h, model) => BatchScreen(h, {
      ...comparisonOptions(h.props, batchComparison, model.wide, model.ready),
      ...text,
      review: batchComparison,
      config: {
        initialWidth: h.props.settings.batchWidth,
        acceptKey: config.keys.accept,
        editKey: config.keys.edit,
        cancelKey: config.keys.cancel,
      },
      onEmit: action => BatchExampleMessage.Requested({ action }),
    }),
  })
  return BrowserHost.mount(BatchExample, sample, root, {
    onEmit: action => { root.dataset.request = action._tag },
  })
}
