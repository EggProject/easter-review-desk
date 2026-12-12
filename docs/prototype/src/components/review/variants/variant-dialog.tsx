import { useRef, type ComponentProps, type RefObject } from "react"
import { VariantHtml } from "@/components/review/html/variant-html"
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
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { VariantPicture } from "./variant-picture"
import type { Option, VariantsReview } from "@/lib/types"

export type VariantMarkControls = {
  cancel(): boolean
  isMarking(): boolean
}

function OptionSwitch({
  options,
  selectedId,
  onChange,
  cancelRef,
  disabled,
}: {
  options: Option[]
  selectedId: string
  onChange(id: string): void
  cancelRef: RefObject<VariantMarkControls | null>
  disabled: boolean
}) {
  return (
    <ToggleGroup
      aria-label="Változatok"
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
  /** The button that opened the dialog: the focus returns to it when the dialog closes. */
  returnFocus: RefObject<HTMLElement | null>
  onSelect(): void
  onChange(id: string): void
  onClose(): void
}

export function VariantDialog(props: VariantDialogProps) {
  const { review, option, onSelect, onChange, onClose } = props
  const cancelRef = useRef<VariantMarkControls | null>(null)
  const { state, asking, leave } = useLeaveGuard()
  const saving = state === "saving"

  const handleOpenChange: NonNullable<
    ComponentProps<typeof Dialog>["onOpenChange"]
  > = (open, details) => {
    if (open) return
    if (details.reason === "outside-press") {
      details.cancel()
      if (asking || (state === "free" && cancelRef.current?.isMarking())) return
      leave(onClose)
      return
    }
    if (
      details.reason === "escape-key" &&
      (asking || cancelRef.current?.cancel())
    ) {
      details.cancel()
      return
    }
    onClose()
  }

  return (
    <Dialog open onOpenChange={handleOpenChange}>
      <DialogContent
        className="max-h-[90dvh] overflow-y-auto sm:max-w-4xl"
        showCloseButton={false}
        finalFocus={props.returnFocus}
      >
        <DialogHeader>
          <DialogTitle>{option.label}</DialogTitle>
          <DialogDescription>
            Válassz változatot az összehasonlításhoz.
          </DialogDescription>
        </DialogHeader>
        <OptionSwitch
          options={review.options}
          selectedId={option.id}
          onChange={onChange}
          cancelRef={cancelRef}
          disabled={state !== "free"}
        />
        <VariantContent review={review} option={option} cancelRef={cancelRef} />
        <VariantActions
          saving={saving}
          canSelect={review.status === "waiting-user"}
          onClose={() => leave(onClose)}
          onSelect={() => leave(onSelect)}
        />
      </DialogContent>
    </Dialog>
  )
}

function VariantActions({
  saving,
  canSelect,
  onClose,
  onSelect,
}: {
  saving: boolean
  canSelect: boolean
  onClose(): void
  onSelect(): void
}) {
  return (
    <DialogFooter>
      <Button variant="outline" disabled={saving} onClick={onClose}>
        Bezárás
      </Button>
      <Button disabled={saving || !canSelect} onClick={onSelect}>
        Ezt választom
      </Button>
    </DialogFooter>
  )
}

function VariantContent({
  review,
  option,
  cancelRef,
}: {
  review: VariantsReview
  option: Option
  cancelRef: RefObject<VariantMarkControls | null>
}) {
  if (option.bundle) {
    return (
      <VariantHtml
        key={option.id}
        review={review}
        cancelRef={cancelRef}
        option={{ ...option, bundle: option.bundle }}
      />
    )
  }
  if (option.shot) {
    return (
      <VariantPicture
        key={option.id}
        review={review}
        cancelRef={cancelRef}
        option={{ ...option, shot: option.shot }}
      />
    )
  }
  return <p>{option.description}</p>
}
