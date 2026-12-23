import { Trans, useTranslation } from "@easter-review-desk/i18n/runtime"
import { Fragment } from "react"
import {
  ToggleGroup,
  ToggleGroupItem,
} from "@/components/ui/toggle-group"
import { cn } from "cn"

export type TextLayout = "side" | "combined"

export function TextControls({
  layout,
  onLayout,
  layoutDisabled,
  stats,
  canMark,
}: {
  layout: TextLayout
  onLayout: (value: TextLayout) => void
  layoutDisabled: boolean
  stats: { removed: number; added: number }
  canMark: boolean
}) {
  const { t } = useTranslation("web")
  return (
    <div className="flex flex-wrap items-center gap-3">
      {/* A dimmed control that keeps its focus tells the person why the view cannot change while a mark draft is open. */}
      <ToggleGroup
        data-testid="text-view-selector"
        aria-label={t("editors.text.view")}
        aria-disabled={layoutDisabled || undefined}
        value={[layout]}
        onValueChange={(value) => {
          if (layoutDisabled) return
          if (value[0] === "side" || value[0] === "combined") onLayout(value[0])
        }}
        variant="outline"
      >
        <ToggleGroupItem
          value={"side" satisfies TextLayout}
          aria-disabled={layoutDisabled || undefined}
          className={cn(layoutDisabled && "opacity-50")}
        >
          {t("editors.side")}
        </ToggleGroupItem>
        <ToggleGroupItem
          value={"combined" satisfies TextLayout}
          aria-disabled={layoutDisabled || undefined}
          className={cn(layoutDisabled && "opacity-50")}
        >
          {t("editors.text.combined")}
        </ToggleGroupItem>
      </ToggleGroup>
      <p>
        <Trans
          ns="web"
          i18nKey="editors.text.stats"
          count={stats.removed}
          components={{
            part: <Fragment />,
            added: <Trans ns="web" i18nKey="editors.text.added" count={stats.added} components={{ part: <Fragment /> }} />,
          }}
        />
      </p>
      {canMark && (
        <p className="text-muted-foreground">
          {t("editors.text.hint")}
        </p>
      )}
    </div>
  )
}
