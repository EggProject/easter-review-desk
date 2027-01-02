import { useTranslation } from "@easter-review-desk/i18n/react"
import { config } from "@/config"
import { useCallback, useState } from "react"
import { Pencil, Trash2 } from "lucide-react"
import { useReportDraft } from "@easter-review-desk/review-state/components/review/leave-guard"
import { Button } from "@/components/ui/button"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { useScreenKeys } from "@easter-review-desk/desk-navigation/hooks/use-screen-keys"
import { markerColor } from "@easter-review-desk/review-state/lib/mark-colors"
import { markerShape } from "@easter-review-desk/review-state/lib/mark-view"
import type { Marker } from "@easter-review-desk/domain-schemas/mark"
import { useMarkActions, type MarkChange } from "@easter-review-desk/review-state/components/review/marks/mark-actions"
import { PictureMarkForm } from "./picture-mark-form"

/** Which mark of a list is being rewritten. A list is mounted with its screen, so its Escape acts before the screen's. */
export function useMarkEditing() {
  const [editingId, setEditingId] = useState<string>()
  useScreenKeys(
    editingId
      ? {
          Escape: () => {
            setEditingId(undefined)
          },
        }
      : {}
  )
  return { editingId, setEditingId }
}

export function EditMarkButton({
  marker,
  disabled,
  onEdit,
}: {
  marker: Marker
  disabled: boolean
  onEdit: () => void
}) {
  const { t } = useTranslation("web")
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t("editors.mark.editLabel", { n: marker.n })}
            disabled={disabled}
            onClick={onEdit}
          />
        }
      >
        <Pencil data-icon="inline-start" />
      </TooltipTrigger>
      <TooltipContent {...config.popup}>{t("editors.mark.edit")}</TooltipContent>
    </Tooltip>
  )
}

/** Deletes at once: a mark is one line of text, and drawing it again is the only way to move it. */
export function DeleteMarkButton({
  reviewId,
  marker,
  disabled,
}: {
  reviewId: string
  marker: Marker
  disabled: boolean
}) {
  const { t } = useTranslation("web")
  const actions = useMarkActions()
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t("editors.mark.deleteLabel", { n: marker.n })}
            disabled={disabled}
            onClick={() => {
              actions.deleteMark(reviewId, marker.id)
            }}
          />
        }
      >
        <Trash2 data-icon="inline-start" />
      </TooltipTrigger>
      <TooltipContent {...config.popup}>{t("editors.mark.delete")}</TooltipContent>
    </Tooltip>
  )
}

export function MarkEditor({
  reviewId,
  marker,
  look = "none",
  onClose,
}: {
  reviewId: string
  marker: Marker
  /** What besides the note can change: a text mark has no look, an HTML mark has no shape. */
  look?: "none" | "color" | "color-and-shape"
  onClose: () => void
}) {
  const { t } = useTranslation("web")
  const actions = useMarkActions()
  useReportDraft("draft")
  const [note, setNote] = useState(marker.note)
  const [color, setColor] = useState(markerColor(marker))
  const [shape, setShape] = useState(markerShape(marker))
  // The caret goes to the end: the person adds to the note more often than they start it over.
  const focusNote = useCallback((node: HTMLTextAreaElement | null) => {
    node?.focus()
    node?.setSelectionRange(node.value.length, node.value.length)
  }, [])
  return (
    <PictureMarkForm
      label={t("editors.mark.text", { n: marker.n })}
      noteRef={focusNote}
      note={note}
      setNote={setNote}
      color={look === "none" ? undefined : color}
      setColor={setColor}
      shape={look === "color-and-shape" ? shape : undefined}
      setShape={setShape}
      onSave={() => {
        const change: MarkChange = {
          note,
          ...(look !== "none" ? { color } : {}),
          ...(look === "color-and-shape" ? { shape } : {}),
        }
        actions.updateMark(reviewId, marker.id, change)
        onClose()
      }}
      onCancel={onClose}
    />
  )
}
