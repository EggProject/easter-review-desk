import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { useCapture } from "./capture-provider"
import { useId, type ReactNode, type Ref } from "react"
import { Field, FieldLabel } from "@/components/ui/field"
import { Switch } from "@/components/ui/switch"
import { Toggle } from "@/components/ui/toggle"
import { markControls } from "@/lib/mark-view"
import { HtmlWidthToggle } from "./html-width-toggle"
import type { useHtmlMarks } from "./use-html-marks"

export function HtmlMarkToolbar({
  marks,
  toggleRef,
  children,
}: {
  marks: ReturnType<typeof useHtmlMarks>
  toggleRef: Ref<HTMLButtonElement>
  children?: ReactNode
}) {
  const switchId = useId()
  const { draft } = marks
  const bridge = useCapture()
  const controls = markControls({
    showable: true,
    markable: draft.canDraw,
    visible: marks.visible,
    drawing: draft.drawing,
  })
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <HtmlWidthToggle
          widths={marks.widths}
          width={marks.width}
          onChange={marks.changeWidth}
          disabled={marks.widthDisabled}
        />
        <Field orientation="horizontal" className="w-auto">
          <Switch
            id={switchId}
            checked={marks.visible}
            onCheckedChange={marks.setVisible}
            disabled={draft.pending || !controls.canToggleVisible}
          />
          <FieldLabel htmlFor={switchId}>Jelölések</FieldLabel>
        </Field>
        <Toggle
          ref={toggleRef}
          variant="outline"
          pressed={draft.drawing}
          disabled={!controls.canDraw || draft.pending}
          onPressedChange={marks.changeDrawing}
        >
          Jelölés rajzolása
        </Toggle>
        {children}
      </div>
      {bridge.state === "missing" && (
        <Alert>
          <AlertTitle>A jelöléshez bővítmény kell</AlertTitle>
          <AlertDescription>
            A Review Desk bővítmény készíti a jelölés képét. A prototípust a
            bővítménnyel a docs/extension mappában futtatott npm install és npm
            run open parancsokkal indíthatod.
          </AlertDescription>
        </Alert>
      )}
      {bridge.state === "refused" && (
        <Alert>
          <AlertTitle>A bővítmény ezt a címet nem szolgálja ki</AlertTitle>
          <AlertDescription>
            A bővítmény csak a saját gépedről megnyitott címen készít képet.
            Indítsd a prototípust a docs/extension mappában az npm run open
            paranccsal.
          </AlertDescription>
        </Alert>
      )}
      {draft.drawing && (
        <p className="text-sm text-muted-foreground">
          Kattints egy elemre, vagy húzz keretet a területre. Billentyűzettel a
          nyilak lépnek az elemek között, az Enter megjelöli, az Escape kilép.
        </p>
      )}
    </>
  )
}
