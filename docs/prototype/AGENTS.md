# Review Desk prototype: conventions

A clickable prototype with sample data. It shows the planned app, it is not the app: there is no
server, no network call and nothing is saved.

The submissions screen shows sample data of what the extension would send; sending is not part of the prototype.

## Build shape

- `npm run build` writes one self-contained `dist/index.html` (vite-plugin-singlefile). The file is
  shown inside a frame on a static page, and the same bundle shape is what an MCP App `ui://`
  resource needs. Inside that frame these do not work, so the code never uses them: network
  requests, `localStorage`, `sessionStorage`, IndexedDB, `alert`, `confirm`, `prompt`,
  `window.open`, downloads, a router, the URL hash and the history API.
- The app reads `window.location.search` once at start (`?review=<id>` or `?screen=decisions` or `?screen=submissions`) to choose the first screen.
- One exception to the list above: the "Új fülön" button of an HTML item calls `window.open` on a blob URL. Where the framing page blocks new tabs the button opens nothing, and no fallback is written. In the real app the host opens the address the desk serves the files at.
- One edit to a registry copy: `src/components/ui/sidebar.tsx` wraps its cookie write in `try`/`catch`, because a sandboxed frame can refuse cookies. Nothing reads that cookie.
- An overlay over the frame is part of the picture. Capture failure codes are `timeout`, `refused`, `empty`, `image`, `inactive` and `busy`.
- The capture bridge protocol is the contract with `docs/extension`. The prototype may post messages to its own window for it, and marking an HTML item needs the extension.
- The bridge compares incoming origins with the document's origin and keeps request bookkeeping in `src/lib/capture-requests.ts`. The extension refuses a capture request that does not come from the top page of its tab. Request IDs come from `crypto.getRandomValues` because `crypto.randomUUID` exists only in a secure context.
- The framed page hides its mark layer before sending a draft. It measures the visible area and viewport width when posting, on the second animation frame or after 250 ms, whichever comes first. If the width is below one pixel, it restores the layer and skips the draft.
- A frame gets no `marks` message from a props change while its capture is pending; forced syncs still post.
- `src/frame/frame-marks.ts` and `anchorCore` in `src/lib/mark-anchor.ts` run inside the framed page of an HTML item, where they arrive as text (`toString()`). Each is one function that uses nothing from outside its own body. Inside the framed page `frame-marks.ts` adds its own event listeners and inline styles. The script runs first, removes its own element, and keeps its token in its closure; the desk drops frame messages without the token. The token stops messages posted by the page itself, but the page controls its DOM and can change what a picture shows.
- The screen that is shown is in-memory state (`DeskState.screen`).
- Everything the app shows comes from `src/lib/sample-data.ts`. Nothing reads the real clock: the
  "current time" is `DeskState.now`.
- `src/lib/types.ts` is the contract between the files. Change it only when the task says so.
- A change of screen goes through `openScreen` of the leave guard (`src/components/review/leave-guard.tsx`), never through a direct `open-screen` dispatch; the decision recorder is the one exception. What a control does besides opening the screen goes into `openScreen`'s second argument, so it runs only when the screen really opens. A component that holds a half-written mark or note reports it with `useReportDraft`.
- The batch review panel lists decided pictures under the close button. A row shows a thumbnail that opens the picture in a dialog, and its `Vissza a szerkesztőbe` button selects the picture and opens the note of a picture that needs a change.
- The pictures of a batch review stand in one column. The picture in the editor is never drawn wider than it was captured.
- A mark form scrolls its colour picker and buttons into view when it opens. The form of an HTML mark does it only once its picture has loaded, because the page is photographed as it stands and scrolling earlier cuts the picture.
- The tooltip of `Jelölés rajzolása` on an image pair opens on hover only. The focus returns to that toggle when a drawing ends, and a tooltip opened by that focus would take the next Escape, which has to leave the screen.
- `markControls` in `src/lib/mark-view.ts` decides which of the two mark controls of a viewer can act. A control that cannot act is disabled, never hidden.
- The picture area of an image pair scrolls sideways only. The review's own scroll area scrolls it up and down.
- The mark form of an image pair is a card stuck to the top of the scrolled view, and the pictures stay where they are on the screen when it opens or closes. The browser's scroll anchoring does this, except while the toolbar above the form is on screen: `keepViewStill` in `src/screens/review-image.tsx` scrolls that case by what `formScrollShift` in `src/lib/image-view.ts` gives. The focus returns to the drawing toggle without scrolling to it. When the form would cover the frame it belongs to, the pictures slide down by what `frameUncoverShift` gives, so the frame shows under the form.
- Under the picture of a batch review one `Változtatni` button opens the note form with the colour picker, and a frame can be drawn while the form is open. `frameChangeAction` in `src/lib/batch-view.ts` decides what the save sends: with a frame the note becomes a mark of that frame, without one it becomes the note of the picture. The reducer sets the verdict of a picture to `change` when a mark is added to it and keeps the picture's own note. `useBatchViewer` owns the whole form: the note, the colour and the frame.
- A review screen that passes `lowerPanel` to `ReviewFrame` gets a right panel split in two, each half in its own `ScrollArea`, with a handle between them. The viewer draws into the lower half through `useLowerPanel` and a portal. Only the HTML item does, for its mark list. Under 900 px there is no lower half and the list stays under the page.

## Components

- shadcn/ui on the Base UI base, style `base-nova`, Tailwind v4, lucide icons, import alias `@/`.
- The files in `src/components/ui` and `src/hooks/use-mobile.ts` are registry copies. Do not edit
  them. A component that is not there cannot be added from here (no network): report it instead of
  writing a look-alike.
- `compare-slider.tsx` and `media-player.tsx` come from the Dice UI registry (`@diceui`).
- Base UI composes with the `render` prop (`<DialogTrigger render={<Button />}>`), never `asChild`.
  A custom component passed to `render` must forward its ref and every prop to its DOM element.
- Toasts use `toast.add(...)` from `@/components/ui/toast`.
- Every scrolling area in the app uses `ScrollArea`. Native scrollbars may appear only inside
  registry copies and the framed item page.
- Show a shortcut inside an outline button with
  `<Button variant="outline">Label{" "}<Kbd data-icon="inline-end" className="translate-x-0.5">Key</Kbd></Button>`.
  For a filled button, use
  `<Tooltip><TooltipTrigger render={<Button />}>Label</TooltipTrigger><TooltipContent>Label{" "}<Kbd>Key</Kbd></TooltipContent></Tooltip>`.
  Wherever `Kbd` shows Enter, use
  `<Kbd><span aria-hidden="true">⏎</span><span className="sr-only">Enter</span></Kbd>`
  with the applicable props.

## Rules the shadcn skill enforces

- `className` is for layout only. Never override a component's colours or typography, except the number badge of a mark and the avatar of the agent.
- Semantic tokens only (`bg-primary`, `text-muted-foreground`, `border-destructive`). No raw
  colours such as `bg-blue-500`, no manual `dark:` colour overrides.
- No `space-x-*` or `space-y-*`: use `flex` with `gap-*`. `size-*` when width equals height.
  `truncate` for one-line clipping. `cn()` for conditional classes. No manual `z-index` on overlay
  components.
- Forms: `FieldGroup` + `Field` + `FieldLabel`. Grouped radios or checkboxes: `FieldSet` +
  `FieldLegend`. An option set of 2 to 7 choices: `ToggleGroup`. Inside `InputGroup` use
  `InputGroupInput` or `InputGroupTextarea`.
- Items live in their group: `SelectItem` in `SelectGroup`, `DropdownMenuItem` in
  `DropdownMenuGroup`, `CommandItem` in `CommandGroup`. `TabsTrigger` lives in `TabsList`.
- `Dialog`, `Sheet` and `AlertDialog` always have a title (`className="sr-only"` when hidden).
- `Card` uses its full composition (`CardHeader`, `CardTitle`, `CardDescription`, `CardContent`,
  `CardFooter`).
- `Avatar` always has an `AvatarFallback`.
- Callouts are `Alert`, empty states are `Empty`, dividers are `Separator`, placeholders are
  `Skeleton`, status chips are `Badge`. No hand-made look-alikes.
- An icon inside a `Button` carries `data-icon="inline-start"` or `data-icon="inline-end"` and no
  sizing class.

## Text

- All text the person reads is Hungarian, with correct accents.
- No em dash, no en dash with spaces around it and no `--` as punctuation, anywhere: user-facing
  text, comments, test names.
- Code, identifiers and comments are English. A comment says why, never what.

## Tests and gates

- The five mark colours live as `--mark-*` tokens in `src/index.css` and are mirrored in `src/frame/frame-marks.ts`; a test compares them. A marker without a colour is blue. Text and video marks have no colour.
- Draft capture lifecycle rules live in `src/lib/mark-capture.ts`.
- Pure logic lives in `src/lib` and has Vitest tests next to it (`*.test.ts`). Tests use no DOM, no
  network and no real clock.
- A module may export a helper that only its own test file imports, when the test checks a rule that the public functions do not show on their own.
- Gates, all four must pass: `npm run typecheck`, `npm run lint`, `npm run test`, `npm run build`.
