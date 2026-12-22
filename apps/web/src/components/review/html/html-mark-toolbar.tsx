import { useId, type ReactNode, type Ref } from "react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Field, FieldLabel } from "@/components/ui/field"
import { Switch } from "@/components/ui/switch"
import { Toggle } from "@/components/ui/toggle"
import { markControls } from "@/lib/mark-view"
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
          <FieldLabel htmlFor={switchId}>Jelölések</FieldLabel>
        </Field>
        <Toggle ref={toggleRef} variant="outline" pressed={picking} disabled={pending || !controls.canDraw}
          onPressedChange={onDrawingChange}>
          Jelölés rajzolása
        </Toggle>
        {children}
      </div>
      {bridge === "missing" && (
        <Alert>
          <AlertTitle>A jelöléshez bővítmény kell</AlertTitle>
          <AlertDescription>
            A Review Desk bővítmény készíti a jelölés képét. A prototípust a
            bővítménnyel a docs/extension mappában futtatott npm install és npm
            run open parancsokkal indíthatod.
          </AlertDescription>
        </Alert>
      )}
      {bridge === "refused" && (
        <Alert>
          <AlertTitle>A bővítmény ezt a címet nem szolgálja ki</AlertTitle>
          <AlertDescription>
            A bővítmény csak a saját gépedről megnyitott címen készít képet.
            Indítsd a prototípust a docs/extension mappában az npm run open
            paranccsal.
          </AlertDescription>
        </Alert>
      )}
      {picking && (
        <p className="text-sm text-muted-foreground">
          Kattints egy elemre, vagy húzz keretet a területre. Az Escape kilép.
        </p>
      )}
    </>
  )
}
