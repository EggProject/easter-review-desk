function field(list, label, value, name) {
  if (typeof value !== "string") throw new Error(`Invalid ${label}`)
  const term = document.createElement("dt")
  term.textContent = label
  const detail = document.createElement("dd")
  detail.textContent = value
  if (name !== undefined) detail.dataset.field = name
  list.append(term, detail)
}

async function json(path) {
  const response = await fetch(path)
  if (!response.ok) throw new Error(`${path}: ${response.status}`)
  return response.json()
}

function showError(error) {
  document.getElementById("snapshot-status").textContent = String(error)
}

async function showReview(review, list) {
  const item = await json(`/api/reviews/${encodeURIComponent(review.id)}`)
  if (item.id !== review.id) throw new Error(`Unexpected review for ${review.id}`)
  field(list, "Status", item.status, "status")
  field(list, "Session", item.sessionId)
  for (const comment of item.comments) field(list, "Comment", comment.text, "comment")
  if (item.decision !== undefined) {
    const { id, outcome, optionId, note } = item.decision
    field(list, "Decision", id, "decision")
    field(list, "Outcome", outcome, "outcome")
    if (optionId !== undefined) field(list, "Option", optionId, "option")
    field(list, "Note", note, "note")
  }
}

function reviewRow(review) {
  if (typeof review.id !== "string") throw new Error("Missing review ID")
  const row = document.createElement("details")
  row.dataset.review = review.id
  const heading = document.createElement("summary")
  heading.textContent = review.id
  const detail = document.createElement("dl")
  row.append(heading, detail)
  heading.addEventListener("click", () => { showReview(review, detail).catch(showError) }, { once: true })
  return row
}

const source = new EventSource("/api/events")
source.onmessage = ({ data }) => {
  source.close()
  try {
    const { kind, state } = JSON.parse(data)
    if (kind !== "snapshot" || !Array.isArray(state?.reviews) || !Array.isArray(state?.decisions)) {
      throw new Error("Missing Desk snapshot")
    }
    for (const review of state.reviews) {
      const region = review.status === "decided" ? "decided-rows" : "waiting-rows"
      document.getElementById(region).append(reviewRow(review))
    }
    document.getElementById("snapshot-status").textContent =
      `${state.reviews.length} stored reviews · ${state.decisions.length} stored decisions`
  } catch (error) {
    showError(error)
  }
}
source.onerror = () => {
  source.close()
  showError("Could not read the Desk snapshot")
}

async function search(params) {
  const { decisions } = await json(`/api/decisions?${params.toString()}`)
  if (!Array.isArray(decisions)) throw new Error("Missing decision list")
  const filters = document.getElementById("filters")
  filters.replaceChildren()
  for (const [key, label] of [["text", "Text"], ["issue", "Issue"], ["outcome", "Outcome"], ["from", "From"], ["to", "To"]]) {
    field(filters, label, params.get(key) ?? "", key)
  }
  const results = document.getElementById("results")
  results.replaceChildren(...decisions.map(({ id, reviewTitle, outcome, optionLabel, note, at }) => {
    const item = document.createElement("li")
    if (typeof id !== "string") throw new Error("Missing decision ID")
    item.dataset.decision = id
    const title = document.createElement("strong")
    title.textContent = id
    const fields = document.createElement("dl")
    field(fields, "Review", reviewTitle)
    field(fields, "Outcome", outcome)
    field(fields, "Option", optionLabel)
    field(fields, "Note", note)
    field(fields, "Time", at)
    item.append(title, fields)
    return item
  }))
  document.getElementById("result-count").textContent = `${decisions.length} ${decisions.length === 1 ? "result" : "results"}`
}

const params = new URLSearchParams(location.search)
for (const link of document.querySelectorAll("nav a[data-issue]")) {
  const filters = new URLSearchParams(params)
  filters.set("issue", link.dataset.issue)
  link.href = `?${filters.toString()}`
  link.addEventListener("click", (event) => {
    event.preventDefault()
    history.replaceState(null, "", link.href)
    search(filters).catch(showError)
  })
}
