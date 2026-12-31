import { suite } from "./config.ts"
import { symlink, writeFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { join } from "node:path"
import { compilerRuntimeAliasSource } from "@easter-review-desk/browser-harness/browser/compiler-runtime-alias"

const indexHtml = `<!doctype html>
<html lang="hu">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Review Desk</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/main.tsx"></script>
  </body>
</html>
`

// The queue, the item frame, the decision log and the submissions list are the real screens. The palette sits in the shell,
// and the item holds the one half-written mark that the leave guard asks about.
const mainTsx = `import { useEffect, useState } from "react"
import { createRoot } from "react-dom/client"
import { createTranslations } from "@easter-review-desk/i18n/react"
import { AppShellProviders } from "@/components/app-providers"
import { AppHeader } from "@/components/app-header"
import { AppSidebar } from "@/components/app-sidebar"
import { CommandPalette } from "@/components/command-palette"
import { LeaveDialog } from "@/components/review/leave-guard"
import { LeaveGuardProvider, useLeaveGuard, useReportDraft } from "@easter-review-desk/review-state/components/review/leave-guard"
import { ReviewFrame } from "@/components/review/review-frame"
import { ThemeProvider } from "@/components/theme-provider"
import { Button } from "@/components/ui/button"
import { Field, FieldLabel } from "@/components/ui/field"
import { ScrollArea } from "@/components/ui/scroll-area"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { Textarea } from "@/components/ui/textarea"
import { feedback } from "@/lib/desk-feedback"
import { initialScreenFromSearch } from "@easter-review-desk/desk-navigation/desk-navigation"
import { DeskProvider, useDesk } from "@easter-review-desk/review-state/lib/desk-context"
import { deskStateFromSnapshot } from "@easter-review-desk/review-state/lib/desk-snapshot"
import { readInitialSnapshot } from "@easter-review-desk/review-state/lib/snapshot-stream"
import { DecisionsScreen } from "@/screens/decisions"
import { InboxScreen } from "@/screens/inbox"
import { SubmissionsScreen } from "@/screens/submissions"
import "./fixture.css"

function MarkDraft() {
  const [note, setNote] = useState()
  useReportDraft(note === undefined ? null : "draft")
  return (
    <div className="flex flex-col gap-4 p-4">
      <Button variant="outline" onClick={() => setNote("")}>Jelölőűrlap nyitása</Button>
      {note !== undefined && (
        <Field>
          <FieldLabel htmlFor="mark-note-input">Jelölés megjegyzése</FieldLabel>
          <Textarea id="mark-note-input" value={note} onChange={(event) => setNote(event.target.value)} />
        </Field>
      )}
    </div>
  )
}

function Shell() {
  const { state } = useDesk()
  const { openScreen } = useLeaveGuard()
  const [paletteOpen, setPaletteOpen] = useState(false)
  const { screen } = state
  const review = screen.name === "review" ? state.reviews.find(({ id }) => id === screen.reviewId) : undefined
  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset className="h-dvh min-w-0">
        <ScrollArea className="h-full">
          <div
            data-testid="fixture-screen"
            data-screen={screen.name}
            data-review-id={screen.name === "review" ? screen.reviewId : ""}
            className="relative flex min-h-full flex-col"
          >
            <AppHeader />
            {screen.name === "inbox" && <InboxScreen />}
            {screen.name === "decisions" && (
              <DecisionsScreen onOpenReview={(reviewId) => openScreen({ name: "review", reviewId })} />
            )}
            {screen.name === "submissions" && <SubmissionsScreen />}
            {review && <ReviewFrame key={review.id} review={review}><MarkDraft /></ReviewFrame>}
          </div>
        </ScrollArea>
      </SidebarInset>
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
    </SidebarProvider>
  )
}

function Fixture() {
  const [state, setState] = useState()
  useEffect(() => readInitialSnapshot((snapshot) =>
    setState(deskStateFromSnapshot(snapshot, initialScreenFromSearch(window.location.search, snapshot), "2026-01-05T00:00:00Z"))
  ), [])
  if (!state) return null
  return (
    <ThemeProvider>
      <DeskProvider feedback={feedback} initialScreen={initialScreenFromSearch} initialState={state}>
        <AppShellProviders>
          <LeaveGuardProvider dialog={LeaveDialog}><Shell /></LeaveGuardProvider>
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

function viteConfig(root: string, webSrc: string): string {
  return `import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"
import { webBuildConfig } from ${JSON.stringify(fileURLToPath(new URL("../../../../apps/web/build-options.ts", import.meta.url)))}
export default defineConfig(({ command }) => ({
  ...webBuildConfig(command, react(), tailwindcss()),
  root: ${JSON.stringify(root)},
  resolve: { alias: [
    { find: "@", replacement: ${JSON.stringify(webSrc)} },
    ${compilerRuntimeAliasSource},
  ] },
}))
`
}

export async function writeFixtureProject(tmpRoot: string, webFolder: string): Promise<string> {
  const webSrc = join(webFolder, "src")
  await symlink(join(webFolder, "node_modules"), join(tmpRoot, "node_modules"))
  await Promise.all([
    writeFile(join(tmpRoot, "index.html"), indexHtml),
    writeFile(join(tmpRoot, "main.tsx"), mainTsx),
    writeFile(join(tmpRoot, "fixture.css"), `@import "${join(webSrc, "index.css")}";\n@source "${webSrc}";\n`),
    writeFile(join(tmpRoot, "vite.config.mts"), viteConfig(tmpRoot, webSrc)),
  ])
  return join(tmpRoot, suite.outputDirectory)
}
