import { useTranslation } from "@easter-review-desk/i18n/react"
import type { MarkColor } from "@easter-review-desk/domain-schemas/mark"
import { Button } from "@easter-review-desk/web/ui/button"
import { Card, CardAction, CardContent, CardHeader } from "@easter-review-desk/web/ui/card"
import { Field, FieldLabel } from "@easter-review-desk/web/ui/field"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@easter-review-desk/web/ui/select"
import { Textarea } from "@easter-review-desk/web/ui/textarea"
import { Trash2 } from "lucide-react"
import type { SubmissionMark } from "@easter-review-desk/tab-drafts/request"
import type { PanelSnapshot } from "@easter-review-desk/tab-drafts/tab-drafts"

export function MarkCard({ item, position, sending, actions }: {
  item: SubmissionMark
  position: number
  sending: boolean
  actions: PanelSnapshot["actions"]
}) {
  const { t } = useTranslation("extension")
  const markColors: { value: MarkColor; label: string; swatch: string }[] = [
    { value: "red", label: t("mark.red"), swatch: "bg-mark-red" },
    { value: "blue", label: t("mark.blue"), swatch: "bg-mark-blue" },
    { value: "green", label: t("mark.green"), swatch: "bg-mark-green" },
    { value: "yellow", label: t("mark.yellow"), swatch: "bg-mark-yellow" },
    { value: "purple", label: t("mark.purple"), swatch: "bg-mark-purple" },
  ]
  return (
    <article
      className="@container"
      data-slot="mark"
      data-mark-id={item.mark.id}
      data-mark-kind={item.mark.kind}
    >
      <Card size="sm" className="border-s-4" style={{ borderInlineStartColor: `var(--mark-${item.color})` }}>
        <CardHeader className="items-center">
          <h2 className="text-sm leading-snug font-medium">{t("mark.heading", { position })}</h2>
          <CardAction className="row-span-1 flex items-center gap-1">
            <Select
              items={markColors}
              value={item.color}
              disabled={sending}
              onValueChange={(color) => { if (color) actions.changeColor(item.mark.id, color) }}
            >
              <SelectTrigger id={`color-${item.mark.id}`} size="sm" aria-label={t("mark.color", { position })}>
                <span className="size-3 rounded-full" style={{ backgroundColor: `var(--mark-${item.color})` }} />
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {markColors.map(({ value, label, swatch }) => (
                    <SelectItem key={value} value={value}>
                      <span className={`size-3 rounded-full ${swatch}`} />
                      {label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t("mark.remove", { position })}
              disabled={sending}
              onClick={() => { actions.remove(item.mark.id) }}
            >
              <Trash2 aria-hidden="true" strokeWidth={1.75} />
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent className="grid gap-3 @3xs:grid-cols-2">
          <div className="flex items-center justify-center overflow-hidden rounded-md border border-border bg-muted" data-slot="mark-preview">
            <div className="relative max-w-full">
              <img
                src={item.dataUrl}
                alt={t("mark.image", { position })}
                width={item.width}
                height={item.height}
                className="block h-auto max-h-36 w-auto max-w-full"
              />
              {item.mark.w > 0 && item.mark.h > 0 && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute border-2"
                  style={{
                    borderColor: `var(--mark-${item.color})`,
                    left: `${String(item.mark.x * 100)}%`,
                    top: `${String(item.mark.y * 100)}%`,
                    width: `${String(item.mark.w * 100)}%`,
                    height: `${String(item.mark.h * 100)}%`,
                  }}
                />
              )}
            </div>
          </div>
          <Field className="min-w-0" data-disabled={sending || undefined}>
            <FieldLabel htmlFor={`note-${item.mark.id}`}>{t("mark.note")}</FieldLabel>
            <Textarea
              className="flex-1"
              id={`note-${item.mark.id}`}
              name={`note-${item.mark.id}`}
              autoComplete="off"
              disabled={sending}
              value={item.note}
              onChange={(event) => {
                actions.changeNote(item.mark.id, event.currentTarget.value)
              }}
            />
          </Field>
        </CardContent>
      </Card>
    </article>
  )
}
