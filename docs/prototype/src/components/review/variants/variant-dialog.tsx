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

function OptionSwitch({
  options,
  selectedId,
  onChange,
}: {
  options: Option[]
  selectedId: string
  onChange(id: string): void
}) {
  return (
    <ToggleGroup
      aria-label="Változatok"
      value={[selectedId]}
      onValueChange={(value) => {
        if (value[0]) onChange(value[0])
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
  return (
    <Dialog
      open
      onOpenChange={(open) => {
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
        />
        <VariantContent review={review} option={option} />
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
}: {
  review: VariantsReview
  option: Option
}) {
  if (option.bundle) {
    return (
      <VariantHtml
        key={option.id}
        review={review}
        option={{ ...option, bundle: option.bundle }}
      />
    )
  }
  if (option.shot) {
    return (
      <VariantPicture
        key={option.id}
        review={review}
        option={{ ...option, shot: option.shot }}
      />
    )
  }
  return <p>{option.description}</p>
}
