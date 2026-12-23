import { useTranslation } from "@easter-review-desk/i18n/runtime"
import { useRef, type ComponentProps, type RefObject } from "react"
import { VariantHtml, type VariantHtmlEntries } from "@/components/review/html/variant-html"
import { useLeaveGuard } from "@/components/review/leave-guard"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { ScrollArea } from "@/components/ui/scroll-area"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import type { Option } from "@easter-review-desk/contract/domain/review"
import type { OptionMarkDraft } from "./variant-marks"
import type { VariantsReview } from "./variants-review"
import { VariantPicture } from "./variant-picture"

export type VariantMarkControls = {
  cancel: () => boolean
  isMarking: () => boolean
}

function OptionSwitch({
  options,
  selectedId,
  onChange,
  cancelRef,
  disabled,
}: {
  options: readonly Option[]
  selectedId: string
  onChange: (id: string) => void
  cancelRef: RefObject<VariantMarkControls | null>
  disabled: boolean
}) {
  const { t } = useTranslation("web")
  return (
    <ToggleGroup
      aria-label={t("editors.variants.title")}
      disabled={disabled}
      value={[selectedId]}
      onValueChange={(value) => {
        if (value[0] && !cancelRef.current?.isMarking()) onChange(value[0])
      }}
      variant="outline"
      className="max-w-full flex-wrap"
    >
      {options.map((item) => (
        <ToggleGroupItem key={item.id} value={item.id}>
          {item.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}

type VariantDialogProps = {
  review: VariantsReview
  option: Option
  htmlOrigin?: string
  entries?: VariantHtmlEntries
  /** The button that opened the dialog: the focus returns to it when the dialog closes. */
  returnFocus: RefObject<HTMLElement | null>
  saveMark: (draft: OptionMarkDraft) => Promise<boolean>
  onSelect: () => void
  onChange: (id: string) => void
  onClose: () => void
}

type OpenChange = NonNullable<ComponentProps<typeof Dialog>["onOpenChange"]>

export function VariantDialog(props: VariantDialogProps) {
  const { t } = useTranslation("web")
  const { review, option, htmlOrigin, entries, onSelect, onChange, onClose, saveMark } = props
  const cancelRef = useRef<VariantMarkControls | null>(null)
  const { state, asking, leave } = useLeaveGuard()

  const handleOpenChange: OpenChange = (open, details) => {
    if (open) return
    if (details.reason === "outside-press") {
      details.cancel()
      if (asking || (state === "free" && cancelRef.current?.isMarking())) return
      leave(onClose, "window")
      return
    }
    if (details.reason === "escape-key" && asking) {
      details.cancel()
      details.allowPropagation()
      return
    }
    if (details.reason === "escape-key" && cancelRef.current?.cancel()) {
      details.cancel()
      return
    }
    // A mark being rewritten is a draft the dialog knows only through the guard.
    if (details.reason === "escape-key" && state !== "free") {
      details.cancel()
      leave(onClose, "window")
      return
    }
    onClose()
  }
  return (
    <Dialog open onOpenChange={handleOpenChange}>
      <DialogContent
        className="max-h-[90dvh] p-0 sm:max-w-4xl"
        showCloseButton={false}
        finalFocus={props.returnFocus}
      >
        <ScrollArea className="max-h-[inherit] min-w-0 *:data-[slot=scroll-area-viewport]:max-h-[inherit]">
          <div className="grid gap-4 p-4">
            <DialogHeader>
              <DialogTitle>{option.label}</DialogTitle>
              <DialogDescription>
                {t("editors.variants.hint")}
              </DialogDescription>
            </DialogHeader>
            <OptionSwitch
              options={review.options}
              selectedId={option.id}
              onChange={onChange}
              cancelRef={cancelRef}
              disabled={state !== "free"}
            />
            <VariantContent
              review={review}
              option={option}
              htmlOrigin={htmlOrigin}
              entries={entries}
              cancelRef={cancelRef}
              saveMark={saveMark}
            />
            <VariantActions
              canSelect={review.status === "waiting-user"}
              onClose={() => {
                leave(onClose, "window")
              }}
              onSelect={() => {
                leave(onSelect, "window")
              }}
            />
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  )
}

function VariantActions({
  canSelect,
  onClose,
  onSelect,
}: {
  canSelect: boolean
  onClose: () => void
  onSelect: () => void
}) {
  const { t } = useTranslation("web")
  return (
    <DialogFooter>
      <Button variant="outline" onClick={onClose}>
        {t("editors.close")}
      </Button>
      <Button disabled={!canSelect} onClick={onSelect}>
        {t("editors.variants.choose")}
      </Button>
    </DialogFooter>
  )
}

function VariantContent({
  review,
  option,
  htmlOrigin,
  entries,
  cancelRef,
  saveMark,
}: {
  review: VariantsReview
  option: Option
  htmlOrigin?: string
  entries?: VariantHtmlEntries
  cancelRef: RefObject<VariantMarkControls | null>
  saveMark: (draft: OptionMarkDraft) => Promise<boolean>
}) {
  if (option.bundle) {
    return (
      <VariantHtml
        key={option.id}
        review={review}
        option={{ ...option, bundle: option.bundle }}
        htmlOrigin={htmlOrigin}
        entry={entries?.[option.id]}
        cancelRef={cancelRef}
        saveMark={saveMark}
      />
    )
  }
  if (option.shot) {
    return (
      <VariantPicture
        key={option.id}
        review={review}
        option={{ ...option, shot: option.shot }}
        cancelRef={cancelRef}
        saveMark={saveMark}
      />
    )
  }
  return <p>{option.description}</p>
}
