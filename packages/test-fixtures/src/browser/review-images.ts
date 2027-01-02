import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { createTranslations } from "@easter-review-desk/i18n/runtime"
import { config } from "@easter-review-desk/review-state/config"
import { ReviewImageScreen, ReviewImageEvents } from "@easter-review-desk/screen-review-image/review-image"
import { ReviewFrameEvents } from "@easter-review-desk/ui-review-frame/review-frame"
import { ReviewSidePanelEvents } from "@easter-review-desk/ui-review-side-panel/review-side-panel"
import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { BrowserHost, Html, HtmlSubscription } from "effect/ui/html"
import { comparisonLabels } from "./review-images-labels.ts"
import { imageComparison } from "./review-images-samples.ts"
import { Comparison, comparison, comparisonOptions } from "./review-comparison.ts"

const ImageExampleEvents = Schema.Union([ReviewFrameEvents, ReviewSidePanelEvents, ReviewImageEvents])

const ImageExampleMessage = UiSchema.TaggedEnum({
  Ready: {},
  ChangedWide: { wide: Schema.Boolean },
  Requested: { action: ImageExampleEvents },
})

export async function imageExample(language: Language, root: HTMLElement) {
  const sample = await comparison(language, root, "before-after")
  const translate = (await createTranslations(language)).getFixedT(language, "web")
  const text = comparisonLabels(translate)
  const ImageExample = Html.component({
    name: "ImageExample",
    props: Comparison,
    model: Schema.Struct({ wide: Schema.Boolean, ready: Schema.Boolean }),
    message: ImageExampleMessage,
    events: ImageExampleEvents,
  }).make({
    init: $ => ({ wide: $.props.initialWide, ready: $.props.initiallyReady }),
    update: {
      Ready: $ => $.evolve({ ready: true }),
      ChangedWide: ($, { wide }) => $.evolve({ wide }),
      Requested: ($, { action }) => $.emit(action),
    },
    subscriptions: ({ props, model }) => [
      ...(model.ready ? [] : [
        HtmlSubscription.onCustomEvent("splash-removed", () => ImageExampleMessage.Ready()),
      ]),
      HtmlSubscription.onMediaQuery(props.settings.wideQuery, wide => ImageExampleMessage.ChangedWide({ wide })),
    ],
    view: (h, model) => ReviewImageScreen(h, {
      ...comparisonOptions(h.props, imageComparison, model.wide, model.ready),
      labels: text,
      translate: (...[key, values]) => {
        switch (key) {
          case "editors.fit":
          case "editors.image.fitHint":
          case "editors.image.originalHint":
          case "editors.image.doubleHint":
            return translate(key)
          case "editors.pixels":
          case "editors.image.widthHint":
            return translate(key, values)
          case "editors.image.zoomHint":
            return translate(key, values)
          case "editors.image.compare":
            return translate(key, values)
          case "editors.image.draft":
            return translate(key, values)
          case "editors.image.measured":
            return translate(key, values)
          case "editors.mark.target":
            return translate(key, values)
          case "editors.mark.text":
          case "editors.mark.editLabel":
          case "editors.mark.deleteLabel":
            return translate(key, values)
        }
      },
      review: imageComparison,
      config: {
        ...config.image,
        comparison: h.props.settings.comparison,
        mobileQuery: "(max-width: 767px)",
        popup: h.props.settings.popup,
        cancelKey: config.keys.cancel,
      },
      onEmit: action => ImageExampleMessage.Requested({ action }),
    }),
  })
  return BrowserHost.mount(ImageExample, sample, root, {
    onEmit: action => { root.dataset.request = action._tag },
  })
}
