import { cn } from "cn"
import { createRoot } from "react-dom/client"
import { defaultMarkColor, markColorClasses } from "@/lib/mark-colors"
import { decodeLiveEvent } from "@/lib/snapshot-stream"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import "./fixture.css"

const root = createRoot(document.getElementById("root"))
let record
let source
let snapshots = 0
let updates = 0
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

function render() {
  const assigned = record?.submission.sessionId !== undefined || record?.submission.issueKey !== undefined
  root.render(
    <main className="flex min-w-0 flex-col gap-6 p-4" data-snapshots={snapshots} data-updates={updates}>
      <h1>Beküldések</h1>
      <Group title="Nem hozzárendelt" items={record && !assigned ? [record] : []} />
      <Group title="Hozzárendelt" items={record && assigned ? [record] : []} />
    </main>
  )
}

async function show(submission) {
  const hashes = await Promise.all(submission.marks.map(async ({ picture }) => {
    const response = await fetch(picture.src)
    if (!response.ok) throw new Error(`Could not read screenshot: ${response.status}`)
    const hash = await crypto.subtle.digest("SHA-256", await response.arrayBuffer())
    return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("")
  }))
  record = { submission, hashes }
}

function connect() {
  source?.close()
  source = new EventSource("/api/events")
  source.onmessage = ({ data }) => {
    pending = pending.then(async () => {
      const event = decodeLiveEvent(data)
      if (event.kind === "submission") {
        await show(event.submission)
        updates++
      } else if (event.kind === "snapshot") {
        if (record !== undefined) {
          // The shared snapshot has no submissions. Recheck the previously seen ID on disk.
          const response = await fetch(`/probe/submission?id=${encodeURIComponent(record.submission.id)}`)
          if (!response.ok) throw new Error(`Could not read stored submission: ${response.status}`)
          const stored = decodeLiveEvent(`{"kind":"submission","submission":${await response.text()}}`)
          if (stored.kind !== "submission") throw new Error("Missing stored submission")
          await show(stored.submission)
        }
        snapshots++
      }
      render()
    }).catch((error) => { console.error(error) })
  }
}

window.addEventListener("probe-reconnect", connect)
connect()
