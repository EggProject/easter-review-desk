import { useRef, type RefObject } from "react"
import { SubmissionCard } from "@/components/submissions/submission-card"
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { useDesk } from "@/lib/desk-context"
import { submissionGroups } from "@/lib/submission-view"
import type { Submission } from "@/lib/types"

function SubmissionGroup({
  title,
  items,
  assignedHeading,
  headingRef,
}: {
  title: string
  items: Submission[]
  assignedHeading: RefObject<HTMLHeadingElement | null>
  headingRef?: RefObject<HTMLHeadingElement | null>
}) {
  return (
    <section className="flex flex-col gap-3" aria-label={title}>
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
        items.map((item) => (
          <SubmissionCard
            key={item.id}
            submission={item}
            assignedHeading={assignedHeading}
          />
        ))
      )}
    </section>
  )
}

export function SubmissionsScreen() {
  const { state } = useDesk()
  const assignedHeading = useRef<HTMLHeadingElement>(null)
  const groups = submissionGroups(state.submissions)
  return (
    <section
      aria-label="Beküldések"
      className="flex min-w-0 flex-col gap-6 p-4"
    >
      <h1>Beküldések</h1>
      <SubmissionGroup
        title="Nem hozzárendelt"
        items={groups.unassigned}
        assignedHeading={assignedHeading}
      />
      <SubmissionGroup
        title="Hozzárendelt"
        items={groups.assigned}
        assignedHeading={assignedHeading}
        headingRef={assignedHeading}
      />
    </section>
  )
}
