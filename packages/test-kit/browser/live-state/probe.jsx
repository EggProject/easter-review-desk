import { useEffect, useState } from "react"
import { createRoot } from "react-dom/client"
import { createTranslations } from "@easter-review-desk/i18n/runtime"
import { Button } from "@/components/ui/button"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Textarea } from "@/components/ui/textarea"
import { Toaster } from "@/components/ui/toast"
import { feedback } from "@/lib/desk-context"
import { initialScreenFromSearch } from "@easter-review-desk/desk-navigation/desk-navigation"
import { DeskProvider, useDesk } from "@easter-review-desk/review-state/lib/desk-context"
import { deskStateFromSnapshot } from "@easter-review-desk/review-state/lib/desk-snapshot"
import { readInitialSnapshot } from "@easter-review-desk/review-state/lib/snapshot-stream"
import "./fixture.css"

function Probe() {
  const { state, writes } = useDesk()
  const [text, setText] = useState("")
  const [sending, setSending] = useState(false)
  const batch = state.reviews.find(({ kind }) => kind === "batch")
  const copy = state.reviews.find(({ sessionId }) => sessionId === "copy-session")
  const frame = batch?.frames[0]
  const submission = state.submissions[0]

  async function send(operation) {
    setSending(true)
    try {
      await operation()
      setText("")
    } catch {
      // The provider reports the refusal so the draft can stay in the field.
    } finally {
      setSending(false)
    }
  }

  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-5 p-6">
      <h1>Live desk · {new URLSearchParams(location.search).get("desk")}</h1>
      <p role="status">{state.reviews.length} reviews · {state.decisions.length} {state.decisions.length === 1 ? "decision" : "decisions"}</p>
      <table>
        <thead><tr><th>Review</th><th>Session</th><th>Status</th><th>Decision</th><th>Comments</th><th>Marks</th><th>Pictures</th></tr></thead>
        <tbody>
          {[...state.reviews].sort((a, b) => a.id.localeCompare(b.id)).map((review) => {
            const decision = state.decisions.find(({ id }) => id === review.decisionId)
            return (
              <tr key={review.id} data-review={review.id}>
                <th scope="row">{review.id}</th>
                <td>{review.sessionId}</td>
                <td>{review.status}</td>
                <td>{decision && [decision.id, decision.outcome, decision.note].join(" · ")}</td>
                <td>{review.comments.map(({ id, author, text: note }) => <p key={id}>{author} · {note}</p>)}</td>
                <td>{review.markers.map(({ id, frameId, author, note, x, y, w, h }) =>
                  <p key={id}>{[id, frameId, author, note, [x, y, w, h].join(", ")].join(" · ")}</p>)}</td>
                <td>{review.kind === "batch" && review.frames.map(({ id, verdict, note }) =>
                  <p key={id}>{[id, verdict, note].filter(Boolean).join(" · ")}</p>)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <ul aria-label="Submissions">
        {state.submissions.map(({ id, sessionId, issueKey }) =>
          <li key={id}>{[id, sessionId, issueKey].filter(Boolean).join(" · ")}</li>)}
      </ul>
      <FieldGroup>
        <Field data-disabled={sending}>
          <FieldLabel htmlFor="note">Note or assignment session</FieldLabel>
          <Textarea id="note" disabled={sending} value={text} onChange={(event) => setText(event.target.value)} />
        </Field>
      </FieldGroup>
      <div className="flex flex-wrap gap-2">
        <Button disabled={sending || !copy} onClick={() => copy && void send(() => writes.decide({
          params: { reviewId: copy.id }, payload: { outcome: "accepted", note: text },
        }))}>Save decision</Button>
        <Button disabled={sending || !batch} onClick={() => batch && void send(() => writes.comment({
          params: { reviewId: batch.id }, payload: { author: "user", text },
        }))}>Save comment</Button>
        <Button disabled={sending || !batch || !frame} onClick={() => batch && frame && void send(() => writes.saveMark({
          params: { reviewId: batch.id },
          payload: { kind: "batch", frameId: frame.id, author: "user", x: 0, y: 0, w: 1, h: 1, note: text },
        }))}>Save mark</Button>
        <Button disabled={sending || !batch || !frame} onClick={() => batch && frame && void send(() => writes.setFrameResult({
          params: { reviewId: batch.id, frameId: frame.id }, payload: { verdict: "change", note: text },
        }))}>Save picture verdict</Button>
        <Button disabled={sending || !submission} onClick={() => submission && void send(() => writes.assign({
          params: { submissionId: submission.id }, payload: { sessionId: text, issueKey: "DESK" },
        }))}>Assign submission</Button>
      </div>
    </main>
  )
}

function App() {
  const [initialState, setInitialState] = useState()
  useEffect(() => readInitialSnapshot((snapshot) => {
    setInitialState(deskStateFromSnapshot(snapshot, initialScreenFromSearch(location.search, snapshot)))
  }), [])
  if (!initialState) return null
  return (
    <DeskProvider feedback={feedback} initialScreen={initialScreenFromSearch} initialState={initialState}>
      <Toaster><Probe /></Toaster>
    </DeskProvider>
  )
}

const root = document.getElementById("root")
if (!root) throw new Error("Missing probe root")
await createTranslations()
createRoot(root).render(<App />)
