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
- A change of screen goes through `openScreen` of the leave guard (`src/components/review/leave-guard.tsx`), never through a direct `open-screen` dispatch; the decision recorder is the one exception. What a control does besides opening the screen goes into `openScreen`'s second argument, so it runs only when the screen really opens. A component that holds a half-written mark or note reports it with `useReportDraft`: `draft` when the controls around it stay locked until it is saved or dropped, `note` for a text typed next to the buttons that send it (the decision note, a new comment). A note asks before the screen changes and locks nothing. A window over the screen (the enlarged variant) closes through `leave(action, "window")`, which asks for a draft only, because a note stays on the screen under the window.
- The batch review panel lists decided pictures under the close button. A row shows a thumbnail that opens the picture in a dialog, and its `Vissza a szerkesztőbe` button selects the picture.
- The pictures of a batch review stand in one column. The picture in the editor is never drawn wider than it was captured.
- The left list of a batch review holds the pictures still to look at, and the picture in the editor until the person moves on (`openFrames` in `src/lib/batch-view.ts`). A picture with a verdict is in the list of decided pictures. `useBatchFrames` holds the picture in the editor by its id, so a verdict does not move the editor to the next picture.
- The batch screen passes `ownScroll` to `ReviewFrame`: at 900 px and wider the page does not scroll, and the left list, the editor and the right panel each scroll in their own `ScrollArea`.
- A mark form scrolls its colour picker and buttons into view when it opens. The form of an HTML mark does it only once its picture has loaded, because the page is photographed as it stands and scrolling earlier cuts the picture.
- The tooltip of `Jelölés rajzolása` on an image pair opens on hover only. The focus returns to that toggle when a drawing ends, and a tooltip opened by that focus would take the next Escape, which has to leave the screen.
- `markControls` in `src/lib/mark-view.ts` decides which of the two mark controls of a viewer can act. A control that cannot act is disabled, never hidden.
- The picture area of an image pair scrolls sideways only. The review's own scroll area scrolls it up and down.
- The mark form of an image pair is a card stuck to the top of the scrolled view, and the pictures stay where they are on the screen when it opens or closes. The browser's scroll anchoring does this, except while the toolbar above the form is on screen: `keepViewStill` in `src/screens/review-image.tsx` scrolls that case by what `formScrollShift` in `src/lib/image-view.ts` gives. The focus returns to the drawing toggle without scrolling to it. When the form would cover the frame it belongs to, the pictures slide down by what `frameUncoverShift` gives, so the frame shows under the form.
- Under the picture of a batch review `Változtatni` opens the mark form: a shape, a colour and a note. The save needs a frame drawn on the picture, and the picture stays in the editor after it. The note of the whole picture has its own field and its own save under the mark list (`FrameComment`), and is never part of the mark form. The reducer sets the verdict of a picture to `change` when a mark is added to it or its note is saved.
- Anything half-written on the batch screen (the mark form, a mark being rewritten, an unsaved note of the picture) reports a draft, and `useBatchViewer` reads the leave guard: while its state is not `free`, no other picture can be chosen and `Rendben` is disabled.
- `Rendben` on a picture that has a note or marks of the person asks first (`okQuestion` in `src/lib/batch-view.ts`), because the verdict deletes them. A picture marked as fine has no note and no marks of the person. The question gets `finalFocus={false}` and gives the focus back to the editor itself: the editor is a container outside the tab order, and given as the final focus the dialog focuses the first button inside it, where the arrow keys no longer step to the next picture.
- A mark of a picture has a shape (`Marker.shape`, a rectangle when left out) and a colour. While the person drags, the frame is drawn with the pen they chose (`MarkPen`), not recoloured after the release.
- The person can rewrite their own marks in every mark list: the note, and the colour and shape where the mark has them (`MarkEditor`, the `update-marker` action), and delete them at once (`DeleteMarkButton`, the `delete-marker` action). The agent's marks can be neither rewritten nor deleted. Deleting the last own mark of a batch picture that has no note takes the verdict of the picture away. `useMarkEditing` holds which mark is open and its Escape. Call it in a component that is mounted with the screen: a key handler added later acts after the screen's own Escape. The batch screen holds it in `BatchLayout` for this reason.
- `ReviewFrame` has a full screen mode for every kind of item: the viewer is fixed over the whole window and stays where it is in the tree, so a half-written mark survives. Escape leaves it after the viewer's own Escape handlers and before the one that leaves the item (`RestoreKey`). A viewer reads the mode with `useMaximized`. In full screen the batch screen shows the picture in the editor alone, without the filter row and the list of pictures (`batchChrome`).
- An image pair and a two-pane HTML item can show the two sides under each other (`Egymás alatt`). Marks work on the views `viewShowsMarks` in `src/lib/image-view.ts` names.
- A fitted column of an image pair is as wide as its picture at most, so two narrow pictures stand next to each other.
- On a text item the mark button stands over the selected text (`markButtonPlace` in `src/lib/text-view.ts`), and `M` does the same. The removed and added words use the `diff-removed` and `diff-added` colour tokens of `src/index.css`.
- On a video item a frame can be drawn on the paused picture while the mark form is open. The frame shows only at the moment its mark was made (`framesAt` in `src/lib/video-view.ts`). The frame is measured in the 16:9 stage of the player, which is wider than the sample recording.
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
- Collapsed to icons, the sidebar shows the icons of the three screens with a tooltip each. Expanded, the buttons get no `tooltip` prop (`menuTooltip`): the registry sidebar only hides that tooltip, it still opens on focus and takes the first Escape. The header text, the issue list and the footer are hidden with `group-data-[collapsible=icon]:hidden`.
- Every scrolling area in the app uses `ScrollArea`. Native scrollbars may appear only inside
  registry copies and the framed item page.
- Show a shortcut inside its button, filled or outline, never only in a tooltip:
  `<Button>Label{" "}<Kbd data-icon="inline-end" className="translate-x-0.5">Key</Kbd></Button>`.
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

- The five mark colours live as `--mark-*` tokens in `src/index.css` and are mirrored in `src/frame/frame-marks.ts`; a test compares them. A marker without a colour is blue. A text mark has no colour, and a video mark has one only with a frame.
- Draft capture lifecycle rules live in `src/lib/mark-capture.ts`.
- Pure logic lives in `src/lib` and has Vitest tests next to it (`*.test.ts`). Tests use no DOM, no
  network and no real clock.
- A module may export a helper that only its own test file imports, when the test checks a rule that the public functions do not show on their own.
- Gates, all four must pass: `npm run typecheck`, `npm run lint`, `npm run test`, `npm run build`.
