import { useId, type ReactNode, type Ref } from "react"
import { Field, FieldLabel } from "@/components/ui/field"
import { Switch } from "@/components/ui/switch"
import { Toggle } from "@/components/ui/toggle"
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
            disabled={draft.saving}
          />
          <FieldLabel htmlFor={switchId}>Jelölések</FieldLabel>
        </Field>
        <Toggle
          ref={toggleRef}
          variant="outline"
          pressed={draft.drawing}
          disabled={!draft.canDraw || draft.saving}
          onPressedChange={marks.changeDrawing}
        >
          Jelölés rajzolása
        </Toggle>
        {children}
      </div>
      {draft.drawing && (
        <p className="text-sm text-muted-foreground">
          Kattints egy elemre, vagy húzz keretet a területre. Billentyűzettel a
          nyilak lépnek az elemek között, az Enter megjelöli, az Escape kilép.
        </p>
      )}
    </>
  )
}
