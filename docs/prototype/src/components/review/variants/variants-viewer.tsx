import { useRef, useState } from "react"
import { PictureMarkOverlay } from "@/components/review/marks/picture-mark-overlay"
import { HtmlBadge } from "@/components/review/html/html-badge"
import { HtmlFrame } from "@/components/review/html/html-frame"
import { useReviewDraft } from "@/components/review/review-draft"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { markersOfOption, pictureMarks } from "@/lib/mark-view"
import type { Marker, Option, VariantsReview } from "@/lib/types"
import { VariantDialog } from "./variant-dialog"

function OptionCard({
  option,
  marks,
  selected,
  disabled,
  choose,
  enlarge,
}: {
  option: Option
  marks: Marker[]
  selected: boolean
  disabled: boolean
  choose(): void
  enlarge(button: HTMLElement): void
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{option.label}</CardTitle>
        <CardDescription>{option.description}</CardDescription>
        {option.recommended && (
          <CardAction>
            <Badge>Javasolt</Badge>
          </CardAction>
        )}
      </CardHeader>
      <CardContent>
        {option.bundle && (
          <div className="flex flex-col gap-2">
            <HtmlBadge bundle={option.bundle} />
            <HtmlFrame
              bundle={option.bundle}
              marks={marks.filter((mark) => mark.anchor)}
              title={option.label}
              width="fit"
              className="pointer-events-none h-[240px]"
              tabIndex={-1}
            />
          </div>
        )}
        {!option.bundle && option.shot && (
          <div className="relative">
            <img
              src={option.shot.src}
              alt={option.label}
              className="block w-full"
            />
            <PictureMarkOverlay marks={pictureMarks(marks)} />
          </div>
        )}
      </CardContent>
      <CardFooter className="flex flex-wrap gap-2">
        <Button
          disabled={disabled}
          aria-label={`${option.label}: ${selected ? "Kiválasztva" : "Ezt választom"}`}
          onClick={choose}
          variant={selected ? "secondary" : "default"}
        >
          {selected ? "Kiválasztva" : "Ezt választom"}
        </Button>
        <Button
          variant="outline"
          aria-label={`${option.label} nagyítása`}
          onClick={(event) => enlarge(event.currentTarget)}
        >
          Nagyítás
        </Button>
      </CardFooter>
    </Card>
  )
}

export function VariantsViewer({ review }: { review: VariantsReview }) {
  const { optionId, setOptionId } = useReviewDraft()
  const [openId, setOpenId] = useState<string>()
  const opener = useRef<HTMLElement | null>(null)
  const openOption = review.options.find((option) => option.id === openId)
  return (
    <div className="p-4">
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,280px),1fr))] gap-4">
        {review.current && (
          <Card>
            <CardHeader>
              <CardTitle>Mostani állapot</CardTitle>
              <CardDescription className="sr-only">
                A jelenlegi kép
              </CardDescription>
            </CardHeader>
            <CardContent>
              <img
                src={review.current.src}
                alt="Mostani állapot"
                className="w-full"
              />
            </CardContent>
            <CardFooter className="sr-only">Jelenlegi állapot</CardFooter>
          </Card>
        )}
        {review.options.map((option) => (
          <OptionCard
            key={option.id}
            option={option}
            marks={markersOfOption(review, option.id)}
            selected={optionId === option.id}
            disabled={review.status !== "waiting-user"}
            choose={() => setOptionId(option.id)}
            enlarge={(button) => {
              opener.current = button
              setOpenId(option.id)
            }}
          />
        ))}
      </div>
      {openOption && (
        <VariantDialog
          review={review}
          option={openOption}
          returnFocus={opener}
          onChange={setOpenId}
          onClose={() => setOpenId(undefined)}
          onSelect={() => {
            setOptionId(openOption.id)
            setOpenId(undefined)
          }}
        />
      )}
    </div>
  )
}
