// The shape is the desk snapshot of the contract. The page decodes it with the contract schema, so a wrong
// field fails the suite there.
export const priceReviewId = "r-price"
export const priceDecisionId = "D-PRICE"
export const priceDecisionNote = "Az ár maradjon a kártya alján."
export const priceDecisionOption = "Az új ár marad"
export const mobileReviewId = "r-menu"
export const controlReviewId = "r-control"
export const arrowReviewId = "r-carousel"

const base = { issueKey: "SHOP-101", sessionId: "s-w27", rounds: [], options: [], markers: [], comments: [] }

function review(id: string, title: string, question: string, page: string, tags: readonly string[], day: number) {
  return {
    ...base, id, title, question, page, tags, kind: "text" as const, status: "waiting-user" as const,
    createdAt: `2026-01-0${String(day)}T09:00:00.000Z`,
    before: { label: "Előtte", text: "A régi szöveg." }, after: { label: "Utána", text: "Az új szöveg." },
  }
}

function decision(id: string, reviewId: string, reviewTitle: string, optionLabel: string, note: string, day: number) {
  return {
    id, reviewId, reviewTitle, optionLabel, note, issueKey: "SHOP-101", sessionId: "s-w27",
    outcome: "accepted" as const, at: `2026-01-0${String(day)}T12:00:00.000Z`,
  }
}

// Only r-price and D-PRICE hold the letters "ar" once the accents are ignored. The other
// rows are the controls that the query must not return.
export const snapshot = {
  reviews: [
    review(priceReviewId, "Ár", "Hol álljon az új ár?", "Termékkártya", ["ár"], 1),
    review(controlReviewId, "Szín", "Elég sötét a gomb színe?", "Gomb", ["szín"], 2),
    review(mobileReviewId, "Menü", "Elférnek a kategóriák?", "Fejléc", ["mobil"], 3),
    review(arrowReviewId, "Lapozó nyíl a körhintán", "Hová kerüljön a lapozó nyíl?", "Körhinta", ["körhinta"], 4),
  ],
  decisions: [
    decision(priceDecisionId, priceReviewId, "Ár", priceDecisionOption, priceDecisionNote, 1),
    decision("D-CONTROL", controlReviewId, "Szín", "Rendben", "Mehet.", 2),
    decision("D-NYIL", arrowReviewId, "Lapozó nyíl a körhintán", "Egyik sem", "A sor alatti nyíl magasságot foglal, ez így nem jó.", 3),
  ],
  submissions: [],
  sessions: [{ id: "s-w27", folder: "/work/s-w27" }],
  issues: [{ key: "SHOP-101", title: "Termékkártya és terméklista" }],
}
