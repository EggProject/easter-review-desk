import { mkdir, symlink, writeFile } from "node:fs/promises"
import { join } from "node:path"

function indexHtml(): string {
  return `<!doctype html>
<html lang="hu">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Review Desk Image Variants Fixture</title>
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

export default defineConfig({
  root: ${JSON.stringify(root)},
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": ${JSON.stringify(webSrc)},
    },
  },
})
`
}

function mainTsx(): string {
  return `import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { ThemeProvider } from "@/components/theme-provider"
import "./fixture.css"
import { FixtureRoot } from "./fixture-app"

const rootElement = document.getElementById("root")
if (!rootElement) throw new Error("Missing #root element")

createRoot(rootElement).render(
  <StrictMode>
    <ThemeProvider>
      <FixtureRoot />
    </ThemeProvider>
  </StrictMode>
)
`
}

function fixtureAppTsx(): string {
  return `import { useEffect, useState } from "react"
import { LeaveGuardProvider } from "@/components/review/leave-guard"
import {
  MarkActionsProvider,
  type MarkActions,
} from "@/components/review/marks/mark-actions"
import { TooltipProvider } from "@/components/ui/tooltip"
import { DeskProvider, useDesk } from "@/lib/desk-context"
import { deskStateFromSnapshot } from "@/lib/desk-snapshot"
import { readInitialSnapshot } from "@/lib/snapshot-stream"
import type { DeskState } from "@/lib/types"
import { ReviewVariantsScreen } from "@/screens/review-variants"

async function requestJson(path: string, init?: RequestInit): Promise<unknown> {
  const response = await fetch(path, init)
  const value: unknown = await response.json()
  if (!response.ok) {
    throw new Error(
      "Request failed: " + path + " (" + String(response.status) + ") " + JSON.stringify(value)
    )
  }
  return value
}

// The real mark handlers stand behind the proxy, so an edit or a delete goes through them.
const actions: MarkActions = {
  updateMark(reviewId, markerId, change) {
    void requestJson(
      "/api/reviews/" + encodeURIComponent(reviewId) + "/markers/" + encodeURIComponent(markerId),
      {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(change),
      }
    ).catch((error: unknown) => {
      console.error("Could not edit the mark", error)
    })
  },
  deleteMark(reviewId, markerId) {
    void requestJson(
      "/api/reviews/" + encodeURIComponent(reviewId) + "/markers/" + encodeURIComponent(markerId),
      {
        method: "DELETE",
        headers: { "content-type": "application/json" },
      }
    ).catch((error: unknown) => {
      console.error("Could not delete the mark", error)
    })
  },
}

function FixtureReview() {
  const { state } = useDesk()
  const snapshot = state.reviews.find((candidate) => candidate.id === "r-carousel")
  const review = snapshot?.kind === "variants" ? snapshot : undefined
  if (review === undefined) return null
  return (
    <MarkActionsProvider actions={actions}>
      <div data-testid="variants-fixture" data-review-id={review.id}>
        <ReviewVariantsScreen review={review} />
      </div>
    </MarkActionsProvider>
  )
}

export function FixtureRoot() {
  const [initialState, setInitialState] = useState<DeskState>()
  useEffect(() => {
    const search = window.location.search
    return readInitialSnapshot((snapshot) => {
      setInitialState(deskStateFromSnapshot(snapshot, search))
    })
  }, [])

  if (!initialState) return null
  return (
    <DeskProvider initialState={initialState}>
      <TooltipProvider>
        <LeaveGuardProvider>
          <FixtureReview />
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
  await writeFile(join(tmpRoot, "vite.config.mts"), viteConfig(tmpRoot, webSrc), "utf8")
  await writeFile(join(tmpRoot, "main.tsx"), mainTsx(), "utf8")
  await writeFile(join(tmpRoot, "fixture-app.tsx"), fixtureAppTsx(), "utf8")
  return outDir
}
