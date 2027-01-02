import { useTranslation } from "@easter-review-desk/i18n/react"
import { useRef, useState } from "react"
import { HtmlBadge } from "@/components/review/html/html-badge"
import { HtmlSchemeProvider, HtmlSchemeToggle } from "@/components/review/html/html-scheme"
import { HtmlFrame, type HtmlFrameHandle } from "@/components/review/html/html-frame"
import type { VariantHtmlEntries } from "@easter-review-desk/desk-navigation/lib/navigation/html-entries"
import { resolveVariantHtmlUrl } from "@/components/review/html/variant-html"
import { MarkActionsProvider } from "@easter-review-desk/review-state/components/review/marks/mark-actions"
import { PictureMarkOverlay } from "@/components/review/marks/picture-mark-overlay"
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
import { pictureMarks } from "@easter-review-desk/review-state/lib/mark-view"
import type { Marker } from "@easter-review-desk/domain-schemas/mark"
import type { Option } from "@easter-review-desk/domain-schemas/review"
import { markersOfOption } from "./variant-marks"
import type { VariantsReview } from "./variants-review"
import { VariantDialog } from "./variant-dialog"
import { useVariantMarkStore } from "./use-variant-mark-store"

const noop = () => {}

function OptionCard({
  review,
  option,
  marks,
  resolved,
  selected,
  disabled,
  choose,
  enlarge,
}: {
  review: VariantsReview
  option: Option
  marks: Marker[]
  resolved: ReturnType<typeof resolveVariantHtmlUrl>
  selected: boolean
  disabled: boolean
  choose: () => void
  enlarge: (button: HTMLElement) => void
}) {
  const { t } = useTranslation("web")
  const frame = useRef<HtmlFrameHandle | null>(null)
  const revealed = useRef<string | undefined>(undefined)
  return (
    <Card>
      <CardHeader>
        <CardTitle>{option.label}</CardTitle>
        <CardDescription>{option.description}</CardDescription>
        {option.recommended && (
          <CardAction>
            <Badge>{t("editors.variants.recommended")}</Badge>
          </CardAction>
        )}
      </CardHeader>
      {option.bundle && (
        <CardContent>
          <div className="flex flex-col gap-2">
            <HtmlBadge bundle={option.bundle} />
            <HtmlFrame
              ref={frame}
              src={resolved?.src}
              marks={
                resolved
                  ? {
                      reviewId: review.id,
                      round: resolved.round,
                      entryPath: resolved.entry.path,
                      bundle: option.bundle,
                      markers: marks,
                      picking: false,
                      onStatus: (status) => {
                        const id = status?.viewport?.found[0]
                        if (id === undefined || revealed.current === id) return
                        revealed.current = id
                        frame.current?.reveal(id)
                      },
                      onDraft: () => false,
                      onCancel: noop,
                    }
                  : undefined
              }
              title={option.label}
              width="fit"
              className="pointer-events-none h-[240px]"
              tabIndex={-1}
            />
          </div>
        </CardContent>
      )}
      {!option.bundle && option.shot && (
        <CardContent>
          <div className="relative">
            <img
              src={option.shot.src}
              alt={option.label}
              className="block w-full"
            />
            <PictureMarkOverlay marks={pictureMarks(marks)} />
          </div>
        </CardContent>
      )}
      <CardFooter className="flex flex-wrap gap-2">
        <Button
          disabled={disabled}
          aria-label={selected
            ? t("editors.variants.selectedLabel", { label: option.label })
            : t("editors.variants.chooseLabel", { label: option.label })}
          onClick={choose}
          variant={selected ? "secondary" : "default"}
        >
          {selected ? t("editors.variants.selected") : t("editors.variants.choose")}
        </Button>
        <Button
          variant="outline"
          aria-label={t("editors.zoom", { label: option.label })}
          onClick={(event) => {
            enlarge(event.currentTarget)
          }}
        >
          {t("editors.variants.enlarge")}
        </Button>
      </CardFooter>
    </Card>
  )
}

export function VariantsViewer({
  review,
  htmlOrigin,
  entries,
}: {
  review: VariantsReview
  htmlOrigin?: string
  entries?: VariantHtmlEntries
}) {
  const { t } = useTranslation("web")
  const { optionId, setOptionId } = useReviewDraft()
  const [openId, setOpenId] = useState<string>()
  const opener = useRef<HTMLElement | null>(null)
  const { markers, actions, save } = useVariantMarkStore(review)
  // The persisted marks feed every card and the dialog, so an edit or a delete reaches both.
  const marked: VariantsReview = {
    ...review,
    markers,
  }
  const openOption = review.options.find((option) => option.id === openId)
  const cards = review.options.map((option) => ({
    option,
    resolved: option.bundle
      ? resolveVariantHtmlUrl({ review, htmlOrigin, entry: entries?.[option.id] })
      : undefined,
  }))
  const hasDocument = cards.some(({ resolved }) => resolved?.src !== undefined)
  const viewer = (
    <MarkActionsProvider actions={actions}>
      <div className="p-4">
        {hasDocument && <div className="mb-3"><HtmlSchemeToggle /></div>}
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,280px),1fr))] gap-4">
          {review.current && (
            <Card>
              <CardHeader>
                <CardTitle>{t("editors.variants.current")}</CardTitle>
                <CardDescription className="sr-only">
                  {t("editors.variants.currentImage")}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <img
                  src={review.current.src}
                  alt={t("editors.variants.current")}
                  className="w-full"
                />
              </CardContent>
              <CardFooter className="sr-only">{t("editors.variants.currentState")}</CardFooter>
            </Card>
          )}
          {cards.map(({ option, resolved }) => (
            <OptionCard
              key={option.id}
              review={marked}
              option={option}
              marks={markersOfOption(marked, option.id)}
              resolved={resolved}
              selected={optionId === option.id}
              disabled={review.status !== "waiting-user"}
              choose={() => {
                setOptionId(option.id)
              }}
              enlarge={(button) => {
                opener.current = button
                setOpenId(option.id)
              }}
            />
          ))}
        </div>
        {openOption && (
          <VariantDialog
            review={marked}
            option={openOption}
            htmlOrigin={htmlOrigin}
            entries={entries}
            returnFocus={opener}
            saveMark={save}
            onChange={setOpenId}
            onClose={() => {
              setOpenId(undefined)
            }}
            onSelect={() => {
              setOptionId(openOption.id)
              setOpenId(undefined)
            }}
          />
        )}
      </div>
    </MarkActionsProvider>
  )
  return review.options.some((option) => option.bundle)
    ? <HtmlSchemeProvider key={review.id}>{viewer}</HtmlSchemeProvider>
    : viewer
}
