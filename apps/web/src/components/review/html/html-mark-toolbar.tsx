import { useTranslation } from "@easter-review-desk/i18n/runtime"
import { useId, type ReactNode, type Ref } from "react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Field, FieldLabel } from "@/components/ui/field"
import { Switch } from "@/components/ui/switch"
import { Toggle } from "@/components/ui/toggle"
import { markControls } from "@easter-review-desk/review-state/lib/mark-view"
import { HtmlWidthToggle } from "./html-width-toggle"
import { HtmlSchemeToggle } from "./html-scheme"
import type { useHtmlMarks } from "./use-html-marks"

export function HtmlMarkToolbar({
  marks,
  hasDocument,
  canDraw,
  picking,
  toggleRef,
  onDrawingChange,
  children,
}: {
  marks: ReturnType<typeof useHtmlMarks>
  hasDocument: boolean
  canDraw: boolean
  picking: boolean
  toggleRef: Ref<HTMLButtonElement>
  onDrawingChange: (pressed: boolean) => void
  children?: ReactNode
}) {
  const { t } = useTranslation("web")
  const switchId = useId()
  const { bridge, pending } = marks.capture
  const controls = markControls({
    showable: true,
    markable: canDraw && bridge === "ready",
    visible: marks.visible,
    drawing: picking,
  })

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <HtmlWidthToggle widths={marks.widths} width={marks.width} onChange={marks.changeWidth}
          disabled={marks.draft !== undefined} />
        {hasDocument && <HtmlSchemeToggle />}
        <Field orientation="horizontal" className="w-auto">
          <Switch id={switchId} checked={marks.visible} onCheckedChange={marks.setVisible}
            disabled={!controls.canToggleVisible} />
          <FieldLabel htmlFor={switchId}>{t("editors.mark.title")}</FieldLabel>
        </Field>
        <Toggle ref={toggleRef} variant="outline" pressed={picking} disabled={pending || !controls.canDraw}
          onPressedChange={onDrawingChange}>
          {t("editors.mark.draw")}
        </Toggle>
        {children}
      </div>
      {bridge === "missing" && (
        <Alert>
          <AlertTitle>{t("editors.html.extensionNeeded")}</AlertTitle>
          <AlertDescription>
            {t("editors.html.extensionHint")}
          </AlertDescription>
        </Alert>
      )}
      {bridge === "refused" && (
        <Alert>
          <AlertTitle>{t("editors.html.addressUnsupported")}</AlertTitle>
          <AlertDescription>
            {t("editors.html.addressHint")}
          </AlertDescription>
        </Alert>
      )}
      {picking && (
        <p className="text-sm text-muted-foreground">
          {t("editors.html.drawHint")}
        </p>
      )}
    </>
  )
}
