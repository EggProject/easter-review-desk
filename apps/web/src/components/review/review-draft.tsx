import { createContext, useContext, useState, type ReactNode } from "react"

type ReviewDraft = {
  optionId?: string
  setOptionId: (id: string | undefined) => void
}

const ReviewDraftContext = createContext<ReviewDraft | null>(null)

export function ReviewDraftProvider({ children }: { children: ReactNode }) {
  const [optionId, setOptionId] = useState<string>()
  return (
    <ReviewDraftContext.Provider value={{ optionId, setOptionId }}>
      {children}
    </ReviewDraftContext.Provider>
  )
}

export function useReviewDraft(): ReviewDraft {
  const draft = useContext(ReviewDraftContext)
  if (!draft)
    throw new Error("useReviewDraft must be used within ReviewDraftProvider")
  return draft
}
