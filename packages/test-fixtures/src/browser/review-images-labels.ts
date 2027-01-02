import { config } from "@easter-review-desk/review-state/config"
import type { ReviewImageLabels } from "@easter-review-desk/screen-review-image/review-image"
import { availableWidths, startWidth } from "@easter-review-desk/review-state/lib/image-view"
import type { TFunction } from "@easter-review-desk/translations/translations"
import type { ImageToolbarProps } from "@easter-review-desk/ui-image-toolbar/image-toolbar"
import type { ImageWarningsOptions } from "@easter-review-desk/ui-image-warnings/image-warnings"
import { markSampleLabels } from "./review-marks-labels.ts"
import { imageComparison } from "./review-images-samples.ts"

export function comparisonToolbar(translate: TFunction<"web">) {
  const toolbar: Pick<ImageToolbarProps, "labels" | "widths" | "views" | "zooms"> = {
    labels: {
      width: translate("editors.image.width"),
      view: translate("editors.image.view"),
      size: translate("editors.image.size"),
      markTitle: translate("editors.mark.title"),
      drawToggle: translate("editors.mark.draw"),
      toggleHint: translate("editors.image.toggleHint"),
      drawHint: translate("editors.image.drawHint"),
      marksHint: translate("editors.image.marksHint"),
      settings: translate("editors.image.settings"),
      settingsHint: translate("editors.image.settingsHint"),
      close: translate("ui.close"),
      done: translate("editors.image.done"),
      draw: translate("editors.image.draw"),
      cancel: translate("editors.cancel"),
      mobileHint: translate("editors.image.mobileHint"),
    },
    widths: availableWidths(imageComparison).map(width => ({
      value: width,
      label: translate("editors.pixels", { width }),
      hint: translate("editors.image.widthHint", { width }),
    })),
    views: {
      side: {
        label: translate("editors.side"),
        hint: translate("editors.image.sideHint"),
      },
      stack: {
        label: translate("editors.image.stack"),
        hint: translate("editors.image.stackHint"),
      },
      slider: {
        label: translate("editors.image.slider"),
        hint: translate("editors.image.sliderHint"),
      },
      fade: {
        label: translate("editors.image.fade"),
        hint: translate("editors.image.fadeHint"),
      },
      difference: {
        label: translate("editors.image.difference"),
        hint: translate("editors.image.differenceHint"),
      },
    },
    zooms: config.image.zooms.map(zoom => ({
      value: zoom,
      label: zoom === "fit" ? translate("editors.fit") : String(zoom) + "%",
      hint: zoom === "fit" ? translate("editors.image.fitHint")
        : zoom === 100 ? translate("editors.image.originalHint")
        : zoom === 200 ? translate("editors.image.doubleHint")
        : translate("editors.image.zoomHint", { zoom }),
    })),
  }
  return toolbar
}

export function comparisonWarnings(translate: TFunction<"web">) {
  const warnings: Pick<ImageWarningsOptions, "labels" | "formatMeasured"> = {
    labels: { widthMismatch: translate("editors.image.widthMismatch") },
    formatMeasured: (side, shot) => translate("editors.image.measured", {
      label: side.label, width: shot.width, measured: shot.measuredWidth,
    }).replace(/<\/?part>/gu, ""),
  }
  return warnings
}

export function comparisonLabels(translate: TFunction<"web">): ReviewImageLabels {
  const toolbar = comparisonToolbar(translate)
  const { list } = markSampleLabels(translate, imageComparison.markers, startWidth(imageComparison))
  const { color, colorNames, shape, shapeNames, save, cancel } = list
  return {
    toolbar: toolbar.labels,
    views: toolbar.views,
    imageViews: {
      missing: translate("editors.image.missing"),
      compare: translate("editors.image.compare", {
        first: imageComparison.sides.find(side => side.id === "a")?.label ?? "",
        second: imageComparison.sides.find(side => side.id === "b")?.label ?? "",
      }),
      fadeAmount: translate("editors.image.fadeAmount"),
      explainDifference: translate("editors.image.explainDifference"),
      heightMismatch: translate("editors.image.heightMismatch"),
    },
    warnings: comparisonWarnings(translate).labels,
    form: { note: translate("editors.mark.note"), color, colorNames, shape, shapeNames, save, cancel },
    list,
  }
}
