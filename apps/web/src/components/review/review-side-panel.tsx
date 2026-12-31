import { Fragment } from "react"
import { Trans, useTranslation } from "@easter-review-desk/i18n/runtime"
import { config } from "@easter-review-desk/review-state/config"
import type { ReactNode } from "react"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import type { Review } from "@easter-review-desk/review-state/lib/types"
import { ReviewDecision } from "./review-decision"
import { ReviewComments, ReviewFacts, ReviewRounds } from "./review-details"

type ReviewTab = typeof config.reviewTab
const tabs = {
  decision: "decision", comments: "comments", rounds: "rounds", facts: "facts",
} satisfies { [Tab in ReviewTab]: Tab }

export function ReviewSidePanel({
  review,
  decisionSlot,
}: {
  review: Review
  decisionSlot?: ReactNode
}) {
  const { t } = useTranslation("web")
  return (
    <Tabs defaultValue={config.reviewTab} className="min-w-0 p-4">
      <TabsList className="max-w-full flex-wrap group-data-horizontal/tabs:h-auto">
        <TabsTrigger value={tabs.decision}>{t("review.decision")}</TabsTrigger>
        <TabsTrigger value={tabs.comments}>
          <Trans ns="web" i18nKey="review.comments" values={{ total: review.comments.length }} components={{ part: <Fragment /> }} />
        </TabsTrigger>
        <TabsTrigger value={tabs.rounds}><Trans ns="web" i18nKey="review.rounds" values={{ total: review.rounds.length }} components={{ part: <Fragment /> }} /></TabsTrigger>
        <TabsTrigger value={tabs.facts}>{t("review.facts")}</TabsTrigger>
      </TabsList>
      <TabsContent value={tabs.decision} keepMounted className="flex flex-col gap-3">
        <p>{review.question}</p>
        {decisionSlot === undefined ? (
          <ReviewDecision review={review} />
        ) : (
          decisionSlot
        )}
      </TabsContent>
      <TabsContent value={tabs.comments} keepMounted>
        <ReviewComments review={review} />
      </TabsContent>
      <TabsContent value={tabs.rounds}>
        <ReviewRounds review={review} />
      </TabsContent>
      <TabsContent value={tabs.facts}>
        <div className="flex flex-col gap-3">
          <ReviewFacts review={review} />
        </div>
      </TabsContent>
    </Tabs>
  )
}
