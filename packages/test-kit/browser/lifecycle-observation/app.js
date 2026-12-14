const decisionNote = "Javítsd a gombot."
const commentText = "Miért került lejjebb?"
const withdrawalReason = "A módosítás már nem kell."

function element(id) {
  const found = document.getElementById(id)
  if (!(found instanceof HTMLElement)) throw new Error(`hiányzó elem: ${id}`)
  return found
}

function field(value, name) {
  if (typeof value !== "object" || value === null) throw new Error(`nem objektum: ${name}`)
  const found = Object.entries(value).find(([key]) => key === name)
  if (found === undefined) throw new Error(`hiányzó mező: ${name}`)
  return found[1]
}

function stringField(value, name) {
  const found = field(value, name)
  if (typeof found !== "string") throw new Error(`nem szöveg: ${name}`)
  return found
}

function arrayField(value, name) {
  const found = field(value, name)
  if (!Array.isArray(found)) throw new Error(`nem lista: ${name}`)
  return found
}

async function postJson(path, body) {
  const response = await fetch(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  })
  return { status: response.status, value: await response.json() }
}

async function getJson(path) {
  const response = await fetch(path)
  if (!response.ok) throw new Error(`sikertelen olvasás: ${path} (${String(response.status)})`)
  return { status: response.status, value: await response.json() }
}

function decisionsText(decisions) {
  return decisions.map((decision) => `${stringField(decision, "id")}: ${stringField(decision, "note")}`).join(", ")
}

function listText(list) {
  return list.every((entry) => typeof entry === "string") ? list.join(", ") : JSON.stringify(list)
}

async function run() {
  const change = element("step-change")
  const changeRequest = element("change-request")
  const changeDecisionId = element("change-decision-id")
  const changeStatus = element("change-status")
  const changeNote = element("change-note")

  const postedDecision = await postJson("/api/reviews/review-change/decisions", {
    outcome: "accepted-with-changes",
    note: decisionNote,
  })
  const decisionId = stringField(postedDecision.value, "id")
  changeRequest.textContent = String(postedDecision.status)
  changeDecisionId.textContent = decisionId
  const changeState = (await getJson("/fixture/state/review-change")).value
  const storedDecisions = arrayField(changeState, "decisions")
  const storedDecision = storedDecisions.find((decision) => stringField(decision, "id") === decisionId)
  if (storedDecision === undefined) throw new Error("a mentett döntésazonosító nincs a tárolóban")
  const changeStatusValue = stringField(changeState, "status")
  changeStatus.textContent = changeStatusValue
  const storedNote = stringField(storedDecision, "note")
  changeNote.textContent = storedNote
  change.dataset.result = JSON.stringify({
    request: postedDecision.status,
    decisionId,
    status: changeStatusValue,
    storedDecisions,
  })

  const comment = element("step-comment")
  const commentRequest = element("comment-request")
  const commentTextElement = element("comment-text")
  const commentStatus = element("comment-status")
  const commentDecisions = element("comment-decisions")

  const postedComment = await postJson("/api/reviews/review-comment/comments", {
    author: "user",
    text: commentText,
  })
  const postedText = stringField(postedComment.value, "text")
  commentRequest.textContent = String(postedComment.status)
  commentTextElement.textContent = postedText
  const commentState = (await getJson("/fixture/state/review-comment")).value
  const commentStatusValue = stringField(commentState, "status")
  const storedComments = arrayField(commentState, "comments")
  const storedDecisionsAfterComment = arrayField(commentState, "decisions")
  commentStatus.textContent = commentStatusValue
  commentDecisions.textContent = String(storedDecisionsAfterComment.length)
  comment.dataset.result = JSON.stringify({
    request: postedComment.status,
    text: postedText,
    status: commentStatusValue,
    comments: storedComments,
    decisions: storedDecisionsAfterComment,
  })

  const withdraw = element("step-withdraw")
  const withdrawWaitingBefore = element("withdraw-waiting-before")
  const withdrawDecisionsBefore = element("withdraw-decisions-before")
  const withdrawRequest = element("withdraw-request")
  const withdrawStatus = element("withdraw-status")
  const withdrawWaitingAfter = element("withdraw-waiting-after")
  const withdrawDecisionsAfter = element("withdraw-decisions-after")

  const stateBefore = (await getJson("/fixture/state/review-withdraw")).value
  const waitingBefore = await getJson("/fixture/waiting")
  const decisionsBefore = arrayField(stateBefore, "decisions")
  withdrawWaitingBefore.textContent = listText(waitingBefore.value)
  withdrawDecisionsBefore.textContent = decisionsText(decisionsBefore)

  const postedWithdrawal = await postJson("/api/reviews/review-withdraw/withdrawal", {
    reason: withdrawalReason,
  })
  const postedReason = stringField(postedWithdrawal.value, "reason")
  withdrawRequest.textContent = String(postedWithdrawal.status)

  const stateAfter = (await getJson("/fixture/state/review-withdraw")).value
  const waitingAfter = await getJson("/fixture/waiting")
  const decisionsAfter = arrayField(stateAfter, "decisions")
  const withdrawStatusValue = stringField(stateAfter, "status")
  withdrawStatus.textContent = withdrawStatusValue
  withdrawWaitingAfter.textContent = listText(waitingAfter.value)
  withdrawDecisionsAfter.textContent = decisionsText(decisionsAfter)
  const withdrawalReasonAfter = field(stateAfter, "withdrawalReason")
  withdraw.dataset.result = JSON.stringify({
    request: postedWithdrawal.status,
    reason: postedReason,
    status: withdrawStatusValue,
    withdrawalReason: withdrawalReasonAfter,
    waitingBefore: waitingBefore.value,
    waitingAfter: waitingAfter.value,
    decisionsBefore,
    decisionsAfter,
  })
}

run().then(
  () => {
    document.body.dataset.run = "done"
  },
  (error) => {
    document.body.dataset.run = `error: ${String(error)}`
  },
)
