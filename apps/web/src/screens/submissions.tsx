import { useRef, useState } from "react"
import type { Submission } from "@easter-review-desk/contract/domain/submission"
import { AssignDialog } from "@/components/submissions/assign-dialog"
import { SubmissionCard } from "@/components/submissions/submission-card"
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { useDesk } from "@/lib/desk-context"
import { submissionGroups } from "@/lib/submission-view"

export function SubmissionsScreen() {
  const { state } = useDesk()
  const assignedHeading = useRef<HTMLHeadingElement>(null)
  const [dialog, setDialog] = useState<{ submission: Submission; opener: HTMLButtonElement }>()
  const { assigned, unassigned } = submissionGroups(state.submissions)
  const groups = [
    { title: "Nem hozzárendelt", headingRef: undefined, items: unassigned },
    { title: "Hozzárendelt", headingRef: assignedHeading, items: assigned },
  ]

  return (
    <section aria-label="Beküldések" className="flex min-w-0 flex-col gap-6 p-4">
      <h1>Beküldések</h1>
      {groups.map(({ title, headingRef, items }) => (
        <section key={title} aria-label={title} className="flex flex-col gap-3">
          <h2
            ref={headingRef}
            tabIndex={headingRef ? -1 : undefined}
            className={headingRef ? "outline-none" : undefined}
          >
            {title} ({items.length})
          </h2>
          {items.length === 0 ? (
            <Empty>
              <EmptyHeader>
                <EmptyTitle>Nincs beküldés ebben a csoportban.</EmptyTitle>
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
