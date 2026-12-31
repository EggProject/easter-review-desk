import { useTranslation } from "@easter-review-desk/i18n/runtime"
import { config } from "@easter-review-desk/review-state/config"
import { useRef, type RefObject } from "react"
import { ScrollArea as ScrollAreaPrimitive } from "@base-ui/react/scroll-area"
import { AppWindow, FileText, Image, Video } from "lucide-react"
import { useInboxFilter } from "@easter-review-desk/review-state/components/inbox-filter-context"
import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyContent,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty"
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item"
import { Kbd } from "@/components/ui/kbd"
import { ScrollArea } from "@/components/ui/scroll-area"
import { reviewThumbs } from "@easter-review-desk/review-state/lib/review-view"
import type { groupReviews } from "@easter-review-desk/review-state/lib/review-logic"
import type { Review } from "@easter-review-desk/review-state/lib/types"
import { InboxBadges } from "./inbox-badges"
import { InboxToolbar } from "./inbox-toolbar"

type RowActions = {
  onFocusRow: (id: string) => void
  onSelect: (id: string) => void
  onOpen: (id: string) => void
}

function RowMedia({ review }: { review: Review }) {
  const shots = reviewThumbs(review, config.thumbnails.list)
  if (shots.length)
    return (
      <ItemMedia>
        {shots.map((shot) => (
          <img
            key={shot.id}
            src={shot.src}
            alt=""
            className="size-8 rounded-sm object-cover"
          />
        ))}
      </ItemMedia>
    )

  return (
    <ItemMedia variant="icon">
      <ReviewIcon review={review} />
    </ItemMedia>
  )
}

function ReviewIcon({ review }: { review: Review }) {
  if (
    review.kind === "html" ||
    (review.kind === "variants" &&
      review.options.some((option) => option.bundle))
  )
    return <AppWindow aria-hidden="true" />
  if (review.kind === "text") return <FileText aria-hidden="true" />
  if (review.kind === "video") return <Video aria-hidden="true" />
  return <Image aria-hidden="true" />
}

function InboxRow({
  review,
  selected,
  onFocusRow,
  onSelect,
  onOpen,
}: RowActions & { review: Review; selected: boolean }) {
  return (
    <Item
      id={`inbox-row-${review.id}`}
      role="button"
      aria-current={selected || undefined}
      tabIndex={0}
      size="sm"
      className="cursor-pointer flex-nowrap"
      variant={selected ? "muted" : "default"}
      onFocus={() => {
        onFocusRow(review.id)
      }}
      onClick={() => {
        onSelect(review.id)
      }}
      onDoubleClick={() => {
        onOpen(review.id)
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault()
          onOpen(review.id)
        }
      }}
    >
      <RowMedia review={review} />
      <ItemContent className="min-w-0">
        <ItemTitle>{review.title}</ItemTitle>
        <ItemDescription className="truncate">
          {review.question}
        </ItemDescription>
        <InboxBadges review={review} />
      </ItemContent>
    </Item>
  )
}

function InboxEmpty({
  searchRef,
}: {
  searchRef: RefObject<HTMLInputElement | null>
}) {
  const { t } = useTranslation("web")
  const { filter, reset } = useInboxFilter()
  const starting =
    filter.scope === "waiting-user" &&
    !filter.query &&
    !filter.kinds.length &&
    !filter.issueKey &&
    !filter.sessionId
  return (
    <Empty>
      <EmptyHeader>
        <EmptyTitle>
          {starting
            ? t("navigation.list.empty")
            : t("navigation.list.noMatch")}
        </EmptyTitle>
      </EmptyHeader>
      {!starting && (
        <EmptyContent>
          <Button
            variant="outline"
            onClick={() => {
              reset()
              searchRef.current?.focus()
            }}
          >
            {t("navigation.list.clearFilters")}
          </Button>
        </EmptyContent>
      )}
    </Empty>
  )
}

export function InboxList({
  groups,
  selectedId,
  ...actions
}: RowActions & {
  groups: ReturnType<typeof groupReviews>
  selectedId?: string
}) {
  const { t } = useTranslation("web")
  const searchRef = useRef<HTMLInputElement>(null)
  return (
    <section
      aria-label={t("navigation.inbox")}
      className="flex h-full min-w-0 flex-col gap-3 p-4"
    >
      <InboxToolbar searchRef={searchRef} />
      <ScrollArea className="min-h-0 flex-1">
        <ScrollAreaPrimitive.Content
          className="flex flex-col gap-3"
          style={{ minWidth: "auto" }}
        >
          {!groups.length && <InboxEmpty searchRef={searchRef} />}
          {groups.map((group) => (
            <section key={group.key} className="flex flex-col gap-1">
              {group.label && (
                <h2>
                  {group.label} ({t("number", { value: group.reviews.length })})
                </h2>
              )}
              <ItemGroup role="group">
                {group.reviews.map((review) => (
                  <InboxRow
                    key={review.id}
                    review={review}
                    selected={review.id === selectedId}
                    {...actions}
                  />
                ))}
              </ItemGroup>
            </section>
          ))}
        </ScrollAreaPrimitive.Content>
      </ScrollArea>
      <div className="flex flex-wrap items-center gap-1">
        <Kbd>J</Kbd>
        <Kbd>↓</Kbd> <span>{t("navigation.list.next")}</span>
        <Kbd>K</Kbd>
        <Kbd>↑</Kbd> <span>{t("navigation.list.previous")}</span>
        <Kbd>
          <span aria-hidden="true">⏎</span>
          <span className="sr-only">{t("key.enter")}</span>
        </Kbd>{" "}
        <span>{t("navigation.open")}</span>
      </div>
    </section>
  )
}
