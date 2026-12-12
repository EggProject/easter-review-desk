import { VariantHtml } from "@/components/review/html/variant-html"
import { Button } from "@/components/ui/button"
import {
  CompareSlider,
  CompareSliderAfter,
  CompareSliderBefore,
  CompareSliderHandle,
  CompareSliderLabel,
} from "@/components/ui/compare-slider"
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
import { markersOfOption } from "@/lib/mark-view"
import type { Option, Shot, VariantsReview } from "@/lib/types"

function Comparison({
  current,
  option,
}: {
  current: Shot
  option: Option & { shot: Shot }
}) {
  const ratio = Math.max(
    current.height / current.measuredWidth,
    option.shot.height / option.shot.measuredWidth
  )
  return (
    <CompareSlider
      aria-label="Képek összehasonlítása"
      style={{ aspectRatio: `${1 / ratio}` }}
    >
      <CompareSliderAfter>
        <img src={current.src} alt="" className="w-full" />
      </CompareSliderAfter>
      <CompareSliderBefore>
        <img src={option.shot.src} alt="" className="w-full" />
      </CompareSliderBefore>
      <CompareSliderLabel side="before">Mostani állapot</CompareSliderLabel>
      <CompareSliderLabel side="after">{option.label}</CompareSliderLabel>
      <CompareSliderHandle />
    </CompareSlider>
  )
}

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

function VariantImage({ option }: { option: Option }) {
  if (!option.shot) return <p>{option.description}</p>
  return <img src={option.shot.src} alt={option.label} className="w-full" />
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
        bundle={option.bundle}
        marks={markersOfOption(review, option.id).filter((mark) => mark.anchor)}
        title={option.label}
      />
    )
  }
  if (review.current && option.shot) {
    return (
      <Comparison
        current={review.current}
        option={{ ...option, shot: option.shot }}
      />
    )
  }
  return <VariantImage option={option} />
}
