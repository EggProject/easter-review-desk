import { useTranslation } from "@easter-review-desk/i18n/runtime"
import { useRef, useState } from "react"
import type { Submission } from "@easter-review-desk/domain-schemas/submission"
import { AssignDialog } from "@/components/submissions/assign-dialog"
import { SubmissionCard } from "@/components/submissions/submission-card"
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { useDesk } from "@easter-review-desk/review-state/lib/desk-context"
import { submissionGroups } from "@easter-review-desk/review-state/lib/submission-view"

export function SubmissionsScreen() {
  const { t } = useTranslation("web")
  const { state } = useDesk()
  const assignedHeading = useRef<HTMLHeadingElement>(null)
  const [dialog, setDialog] = useState<{ submission: Submission; opener: HTMLButtonElement }>()
  const { assigned, unassigned } = submissionGroups(state.submissions)
  const groups = [
    { assigned: false, title: t("submissions.unassigned"), headingRef: undefined, items: unassigned },
    { assigned: true, title: t("submissions.assigned"), headingRef: assignedHeading, items: assigned },
  ]

  return (
    <section aria-label={t("navigation.submissions")} className="flex min-w-0 flex-col gap-6 p-4">
      <h1>{t("navigation.submissions")}</h1>
      {groups.map(({ assigned: hasTarget, title, headingRef, items }) => (
        <section key={String(hasTarget)} aria-label={title} className="flex flex-col gap-3">
          <h2
            ref={headingRef}
            tabIndex={headingRef ? -1 : undefined}
            className={headingRef ? "outline-none" : undefined}
          >
            {title} ({t("number", { value: items.length })})
          </h2>
          {items.length === 0 ? (
            <Empty>
              <EmptyHeader>
                <EmptyTitle>{t("submissions.empty")}</EmptyTitle>
              </EmptyHeader>
            </Empty>
          ) : (
            <div className="flex flex-wrap gap-6">
              {items.map((item) => (
                <SubmissionCard
                  key={item.id}
                  submission={item}
                  onAssign={(opener) => { setDialog({ submission: item, opener }) }}
                />
              ))}
            </div>
          )}
        </section>
      ))}
      {dialog && (
        <AssignDialog
          submission={dialog.submission}
          opener={dialog.opener}
          assignedHeading={assignedHeading}
          onClosed={() => { setDialog(undefined) }}
        />
      )}
    </section>
  )
}
