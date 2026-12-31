import { mkdir, readFile, symlink, writeFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { join } from "node:path"
import { DeskSnapshot } from "@easter-review-desk/http-contract/events/events"
import { Schema } from "effect"
import { uploadReview } from "@easter-review-desk/test-fixtures/browser/app-routes/api"

const decodeSnapshot = Schema.decodeUnknownSync(Schema.fromJsonString(DeskSnapshot))

export async function uploadTextFixture(url: string, fixtureId: string): Promise<string> {
  const snapshot = decodeSnapshot(
    await readFile(new URL("../../fixtures/prototype/snapshot.json", import.meta.url), "utf8")
  )
  const review = snapshot.reviews.find(({ id }) => id === fixtureId)
  if (review?.kind !== "text") throw new Error("Missing prototype text fixture")
  const { sessionId, title, question, kind, issueKey, page, tags, before, after, markers } = review
  const { reviewId } = await uploadReview(url, {
    sessionId, title, question, kind, issueKey, page, tags, before, after, markers,
  })
  return reviewId
}

function indexHtml(): string {
  return `<!doctype html>
<html lang="hu">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Review Desk Text Fixture</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/main.tsx"></script>
  </body>
</html>
`
}

function fixtureCss(webSrc: string): string {
  return `@import "${join(webSrc, "index.css")}";
@source "${webSrc}";
`
}

function viteConfig(root: string, webSrc: string): string {
  return `import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"

import { webBuildConfig } from ${JSON.stringify(fileURLToPath(new URL("../../../../apps/web/build-options.ts", import.meta.url)))}
export default defineConfig(({ command }) => ({
  ...webBuildConfig(command, react(), tailwindcss()),
  root: ${JSON.stringify(root)},
  resolve: {
    alias: {
      "@": ${JSON.stringify(webSrc)},
    },
  },
}))
`
}

function mainTsx(): string {
  return `import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { createTranslations } from "@easter-review-desk/i18n/react"
import { ThemeProvider } from "@/components/theme-provider"
import { Toaster } from "@/components/ui/toast"
import "./fixture.css"
import { FixtureRoot } from "./fixture-app"

const rootElement = document.getElementById("root")
if (!rootElement) throw new Error("Missing #root element")

await createTranslations()
createRoot(rootElement).render(
  <StrictMode>
    <ThemeProvider>
      <Toaster>
        <FixtureRoot />
      </Toaster>
    </ThemeProvider>
  </StrictMode>
)
`
}

function fixtureAppTsx(): string {
  return `import { useEffect, useState } from "react"
import { isRecord } from ${JSON.stringify(fileURLToPath(import.meta.resolve("@easter-review-desk/browser-harness/guards")))}
import { LeaveDialog } from "@/components/review/leave-guard"
import { LeaveGuardProvider } from "@easter-review-desk/review-state/components/review/leave-guard"
import type { TextReview } from "@/components/review/text/text-review"
import { TooltipProvider } from "@/components/ui/tooltip"
import { feedback } from "@/lib/desk-feedback"
import { initialScreenFromSearch } from "@easter-review-desk/desk-navigation/desk-navigation"
import { DeskProvider } from "@easter-review-desk/review-state/lib/desk-context"
import { deskStateFromSnapshot } from "@easter-review-desk/review-state/lib/desk-snapshot"
import { readInitialSnapshot } from "@easter-review-desk/review-state/lib/snapshot-stream"
import type { DeskState } from "@easter-review-desk/review-state/lib/types"
import type { Marker } from "@easter-review-desk/domain-schemas/mark"
import { ReviewTextScreen } from "@/screens/review-text"

function readString(value: Record<string, unknown>, key: string): string {
  const field = value[key]
  if (typeof field !== "string") throw new Error("expected a string: " + key)
  return field
}

function readNumber(value: Record<string, unknown>, key: string): number {
  const field = value[key]
  if (typeof field !== "number") throw new Error("expected a number: " + key)
  return field
}

function readPassage(value: unknown): NonNullable<Marker["passage"]> {
  if (!isRecord(value)) throw new Error("expected a passage object")
  const side = value.side
  if (side !== "before" && side !== "after") throw new Error("invalid passage side")
  return {
    side,
    start: readNumber(value, "start"),
    end: readNumber(value, "end"),
    quote: readString(value, "quote"),
  }
}

function readMarker(value: unknown): Marker {
  if (!isRecord(value)) throw new Error("expected a marker object")
  const author = value.author
  if (author !== "agent" && author !== "user") throw new Error("invalid mark author")
  if (value.passage === undefined) throw new Error("expected a text passage")
  return {
    id: readString(value, "id"),
    n: readNumber(value, "n"),
    author,
    x: readNumber(value, "x"),
    y: readNumber(value, "y"),
    w: readNumber(value, "w"),
    h: readNumber(value, "h"),
    note: readString(value, "note"),
    passage: readPassage(value.passage),
  }
}

function readState(value: unknown): { id: string; markers: Marker[] } {
  if (!isRecord(value) || !Array.isArray(value.markers)) {
    throw new Error("unexpected mark state")
  }
  return { id: readString(value, "id"), markers: value.markers.map(readMarker) }
}

function FixtureReview({ baseReview }: { baseReview: TextReview }) {
  const reviewId = new URLSearchParams(window.location.search).get("review")
  const [serverReview, setServerReview] = useState<TextReview>()
  const [failure, setFailure] = useState<string>()

  useEffect(() => {
    if (reviewId === null) return
    const controller = new AbortController()
    async function load(id: string) {
      const response = await fetch("/fixture/state/" + encodeURIComponent(id), {
        signal: controller.signal,
      })
      if (!response.ok) throw new Error(await response.text())
      const next = readState(await response.json())
      if (!controller.signal.aborted) {
        setServerReview({ ...baseReview, id: next.id, markers: next.markers })
      }
    }
    void load(reviewId).catch((error: unknown) => {
      if (!controller.signal.aborted) {
        setFailure(error instanceof Error ? error.message : String(error))
      }
    })
    return () => { controller.abort() }
  }, [reviewId, baseReview])

  if (failure !== undefined) return <p role="alert">{failure}</p>
  if (serverReview === undefined) return null
  return <ReviewTextScreen review={serverReview} />
}

export function FixtureRoot() {
  const [initialState, setInitialState] = useState<DeskState>()
  useEffect(() => {
    const search = window.location.search
    return readInitialSnapshot((snapshot) => {
      setInitialState(deskStateFromSnapshot(snapshot, initialScreenFromSearch(search, snapshot)))
    })
  }, [])

  if (!initialState) return null
  const baseReview = initialState.reviews.find((candidate) => candidate.id === "r-shipping-text")
  if (baseReview?.kind !== "text") throw new Error("Missing prototype text fixture")
  return (
    <DeskProvider feedback={feedback} initialScreen={initialScreenFromSearch} initialState={initialState}>
      <TooltipProvider>
        <LeaveGuardProvider dialog={LeaveDialog}>
          <div data-testid="text-fixture">
            <FixtureReview baseReview={baseReview} />
          </div>
        </LeaveGuardProvider>
      </TooltipProvider>
    </DeskProvider>
  )
}
`
}

export async function writeFixtureProject(
  tmpRoot: string,
  webFolder: string
): Promise<string> {
  const webSrc = join(webFolder, "src")
  const outDir = join(tmpRoot, "dist")
  await mkdir(tmpRoot, { recursive: true })
  await symlink(join(webFolder, "node_modules"), join(tmpRoot, "node_modules"))
  await writeFile(join(tmpRoot, "index.html"), indexHtml(), "utf8")
  await writeFile(join(tmpRoot, "fixture.css"), fixtureCss(webSrc), "utf8")
  await writeFile(
    join(tmpRoot, "vite.config.mts"),
    viteConfig(tmpRoot, webSrc),
    "utf8"
  )
  await writeFile(join(tmpRoot, "main.tsx"), mainTsx(), "utf8")
  await writeFile(join(tmpRoot, "fixture-app.tsx"), fixtureAppTsx(), "utf8")
  return outDir
}
