import { cn } from "cn"
import { createRoot } from "react-dom/client"
import { createTranslations } from "@easter-review-desk/i18n/runtime"
import { defaultMarkColor, markColorClasses } from "@easter-review-desk/review-state/lib/mark-colors"
import { decodeLiveEvent } from "@easter-review-desk/review-state/lib/snapshot-stream"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import "./fixture.css"

await createTranslations()
const root = createRoot(document.getElementById("root"))
let record
let source
let snapshots = 0
let updates = 0
let sessions = []
let issues = []
let pending = Promise.resolve()

function Group({ title, items }) {
  return (
    <section aria-label={title} className="flex flex-col gap-3">
      <h2>{title} ({items.length})</h2>
      {items.length === 0 ? (
        <Empty><EmptyHeader><EmptyTitle>Nincs beküldés ebben a csoportban.</EmptyTitle></EmptyHeader></Empty>
      ) : items.map(({ submission, hashes }) => (
        <Card key={submission.id} data-submission-id={submission.id}>
          <CardHeader>
            <CardTitle>{submission.pageTitle}</CardTitle>
            <CardDescription>{submission.pageUrl}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-4">
            {submission.marks.map(({ picture, note }, index) => (
              <figure key={picture.src} className="flex w-full max-w-sm flex-col gap-2">
                <div className="relative w-fit">
                  <img src={picture.src} width={picture.width} height={picture.height}
                    className="block h-auto max-h-96 w-auto"
                    alt={`${submission.pageTitle}, ${index + 1}. jelölés képe`} />
                  <span aria-hidden="true" className={cn(
                    "pointer-events-none absolute border-2", markColorClasses[defaultMarkColor].border,
                  )}
                    style={{
                      left: `${picture.x * 100}%`, top: `${picture.y * 100}%`,
                      width: `${picture.w * 100}%`, height: `${picture.h * 100}%`,
                    }} />
                </div>
                <figcaption>{note}</figcaption>
                <code className="break-all">{hashes[index]}</code>
              </figure>
            ))}
          </CardContent>
          <CardFooter className="flex flex-wrap gap-2">
            {[submission.sessionId, submission.issueKey].filter((target) => target !== undefined)
              .map((target) => <Badge key={target} variant="secondary">{target}</Badge>)}
          </CardFooter>
        </Card>
      ))}
    </section>
  )
}

function Targets({ title, values }) {
  return (
    <section aria-label={title} className="flex flex-col gap-3">
      <h2>{title}</h2>
      <ul className="flex flex-wrap gap-2">
        {values.map((value) => <li key={value}><Badge variant="secondary">{value}</Badge></li>)}
      </ul>
    </section>
  )
}

function render() {
  const assigned = record?.submission.sessionId !== undefined || record?.submission.issueKey !== undefined
  root.render(
    <main className="flex min-w-0 flex-col gap-6 p-4" data-snapshots={snapshots} data-updates={updates}>
      <h1>Beküldések</h1>
      <Targets title="Munkamenetek" values={sessions} />
      <Targets title="Feladatok" values={issues} />
      <Group title="Nem hozzárendelt" items={record && !assigned ? [record] : []} />
      <Group title="Hozzárendelt" items={record && assigned ? [record] : []} />
    </main>
  )
}

async function loadRecord(submission) {
  const hashes = await Promise.all(submission.marks.map(async ({ picture }) => {
    const response = await fetch(picture.src)
    if (!response.ok) throw new Error(`Could not read screenshot: ${response.status}`)
    const hash = await crypto.subtle.digest("SHA-256", await response.arrayBuffer())
    return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("")
  }))
  return { submission, hashes }
}

function connect() {
  source?.close()
  source = new EventSource("/api/events")
  source.onmessage = ({ data }) => {
    pending = pending.then(async () => {
      const event = decodeLiveEvent(data)
      if (event.kind === "submission") {
        record = await loadRecord(event.submission)
        updates++
      } else if (event.kind === "snapshot") {
        sessions = event.state.sessions.map(({ id }) => id)
        issues = event.state.issues.map(({ key }) => key)
        const [submission] = event.state.submissions
        record = submission === undefined ? undefined : await loadRecord(submission)
        snapshots++
      }
      render()
    }).catch((error) => { console.error(error) })
  }
}

window.addEventListener("probe-reconnect", connect)
connect()
