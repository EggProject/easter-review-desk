import { useRef, type RefObject } from "react"
import { VariantHtml } from "@/components/review/html/variant-html"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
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
}: {
  options: Option[]
  selectedId: string
  onChange(id: string): void
  cancelRef: RefObject<VariantMarkControls | null>
}) {
  return (
    <ToggleGroup
      aria-label="Változatok"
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

export function VariantDialog({
  review,
  option,
  onSelect,
  onChange,
  onClose,
}: {
  review: VariantsReview
  option: Option
  onSelect(): void
  onChange(id: string): void
  onClose(): void
}) {
  const cancelRef = useRef<VariantMarkControls | null>(null)
  return (
    <Dialog
      open
      onOpenChange={(open, details) => {
        if (
          !open &&
          details.reason === "escape-key" &&
          cancelRef.current?.cancel()
        ) {
          details.cancel()
          return
        }
        if (
          !open &&
          details.reason === "outside-press" &&
          cancelRef.current?.isMarking()
        ) {
          details.cancel()
          return
        }
        if (!open) onClose()
      }}
    >
      <DialogContent
        className="max-h-[90dvh] overflow-y-auto sm:max-w-4xl"
        showCloseButton={false}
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
        />
        <VariantContent review={review} option={option} cancelRef={cancelRef} />
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>
            Bezárás
          </DialogClose>
          <Button
            disabled={review.status !== "waiting-user"}
            onClick={onSelect}
          >
            Ezt választom
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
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
