import { execFileSync } from "node:child_process"
import { symlink, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { compilerRuntimeAliasSource } from "@easter-review-desk/browser-harness/browser/compiler-runtime-alias"

const web = fileURLToPath(new URL("../../../../apps/web/", import.meta.url))
const src = join(web, "src")

const entry = `import { useEffect, useState } from "react"
import { createRoot } from "react-dom/client"
import { createTranslations } from "@easter-review-desk/i18n/react"
import { AppShellProviders } from "@/components/app-providers"
import { AppHeader } from "@/components/app-header"
import { AppSidebar } from "@/components/app-sidebar"
import { LeaveDialog } from "@/components/review/leave-guard"
import { LeaveGuardProvider } from "@easter-review-desk/review-state/components/review/leave-guard"
import { MarkActionsProvider, type MarkActions } from "@easter-review-desk/review-state/components/review/marks/mark-actions"
import { ThemeProvider } from "@/components/theme-provider"
import { ScrollArea } from "@/components/ui/scroll-area"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { feedback } from "@/lib/desk-feedback"
import { initialScreenFromSearch } from "@easter-review-desk/desk-navigation/desk-navigation"
import { DeskProvider, useDesk } from "@easter-review-desk/review-state/lib/desk-context"
import { deskStateFromSnapshot } from "@easter-review-desk/review-state/lib/desk-snapshot"
import type { ImageReview } from "@easter-review-desk/review-state/lib/image-view"
import { readInitialSnapshot } from "@easter-review-desk/review-state/lib/snapshot-stream"
import type { DeskState, Review } from "@easter-review-desk/review-state/lib/types"
import { DecisionsScreen } from "@/screens/decisions"
import { InboxScreen } from "@/screens/inbox"
import { ReviewImageScreen } from "@/screens/review-image"
import "./fixture.css"

function isImageReview(review: Review | undefined): review is ImageReview {
  if (review === undefined) return false
  return review.kind === "before-after" || review.kind === "spec-vs-result" || review.kind === "reference-vs-ours" || review.kind === "single"
}

const actions: MarkActions = {
  updateMark: () => undefined,
  deleteMark: () => undefined,
}

function Shell() {
  const { state, openScreen } = useDesk()
  const screen = state.screen
  const review = screen.name === "review" ? state.reviews.find((item) => item.id === screen.reviewId) : undefined
  const content = screen.name === "inbox"
    ? <InboxScreen />
    : screen.name === "decisions"
      ? <DecisionsScreen onOpenReview={(reviewId) => { openScreen({ name: "review", reviewId }) }} />
      : null
  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset className="h-dvh min-w-0">
        {screen.name === "review" && isImageReview(review) ? (
          <div className="relative flex min-h-full flex-col">
            <AppHeader />
            <MarkActionsProvider actions={actions}>
              <ReviewImageScreen review={review} />
            </MarkActionsProvider>
          </div>
        ) : (
          <ScrollArea className="h-full">
            <div className="relative flex min-h-full flex-col">
              <AppHeader />
              {content}
            </div>
          </ScrollArea>
        )}
      </SidebarInset>
    </SidebarProvider>
  )
}

function Fixture() {
  const [state, setState] = useState<DeskState>()
  useEffect(() => readInitialSnapshot((snapshot) =>
    setState(deskStateFromSnapshot(snapshot, initialScreenFromSearch(window.location.search, snapshot), "2026-01-05T00:00:00Z"))
  ), [])
  if (!state) return null
  return (
    <ThemeProvider defaultTheme="light">
      <DeskProvider feedback={feedback} initialScreen={initialScreenFromSearch} initialState={state}>
        <AppShellProviders>
          <LeaveGuardProvider dialog={LeaveDialog}>
            <Shell />
          </LeaveGuardProvider>
        </AppShellProviders>
      </DeskProvider>
    </ThemeProvider>
  )
}

const root = document.getElementById("root")
if (root === null) throw new Error("Missing fixture root")
await createTranslations()
createRoot(root).render(<Fixture />)
`

export async function buildFixture(folder: string) {
  const dist = join(folder, "dist")
  await symlink(join(web, "node_modules"), join(folder, "node_modules"))
  await Promise.all([
    writeFile(join(folder, "index.html"), `<!doctype html>
<html lang="hu">
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Review Desk</title>
<div id="root"></div>
<script type="module" src="/main.tsx"></script>
</html>`),
    writeFile(join(folder, "main.tsx"), entry),
    writeFile(join(folder, "fixture.css"), `@import "${join(src, "index.css")}";
@source "${src}";`),
    writeFile(join(folder, "vite.config.mts"), `import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"
import { webBuildConfig } from ${JSON.stringify(fileURLToPath(new URL("../../../../apps/web/build-options.ts", import.meta.url)))}
export default defineConfig(({ command }) => ({
  ...webBuildConfig(command, react(), tailwindcss()),
  root: ${JSON.stringify(folder)},
  resolve: { alias: [
    { find: "@", replacement: ${JSON.stringify(src)} },
    ${compilerRuntimeAliasSource},
  ] },
}))`),
  ])
  execFileSync("bun", [
    join(web, "node_modules/vite/bin/vite.js"), "build", "--config",
    join(folder, "vite.config.mts"),
  ], { cwd: folder, stdio: ["ignore", "ignore", "inherit"] })
  return dist
}
