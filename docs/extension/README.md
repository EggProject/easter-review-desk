# Review Desk Chrome extension

The extension lets the Review Desk prototype use Chrome to take a screenshot
when you mark an HTML item. Chrome captures the visible tab with its scrollbars.
The prototype crops the image to the visible portion of the item's frame.

## Open the prototype

Use Node.js 26 and Google Chrome. The launcher uses the standard Google Chrome
application path on macOS. Set the `CHROME_PATH` environment variable if your
Chrome executable is elsewhere.

1. In `docs/prototype`, run `npm run build`.
2. In `docs/extension`, run `npm install`, then `npm run open`.
3. A separate Chrome window opens with a temporary profile. The launcher builds
   and loads the extension, then opens the prototype on a loopback address.
4. Open an HTML review and turn on mark drawing. Click an element or drag a
   box around an area. The prototype takes the picture when you make the mark
   and shows the captured view with the note form. You can write the note later.
5. Quit the separate Chrome instance or press Ctrl+C in the terminal to stop
   the server and remove the temporary Chrome profile.

## Load the extension by hand

1. In `docs/extension`, run `npm install` and `npm run build`.
2. Open `chrome://extensions` in Chrome and turn on **Developer mode**.
3. Click **Load unpacked** and select `docs/extension/.output/chrome-mv3`.

## Capture trust and limits

- Only pages on HTTP or HTTPS loopback origins (`127.0.0.1`, `localhost`, or
  `[::1]`) receive successful replies.
- The app must be the top page of its tab. Requests from frames, including the
  HTML item's own sandboxed frame, are refused.
- The extension only returns screenshots of the asking page's own tab, never
  of another tab or window.
- A capture is taken and returned only while the asking tab is in front in its
  window. A tab that fails the active-tab checks receives the error `inactive`.

Chrome allows two captures per second. The extension spaces additional captures
using a 1050 ms quota window. A capture planned to start more than 2500 ms after
the request arrived receives the error `busy` without reserving a quota slot.
The service worker counts its 3000 ms deadline from when the request reaches it.
The app's own 3000 ms timer starts a little earlier, when it posts the request,
so the app can report a timeout while a capture still completes. The all-sites
host permission lets Chrome capture without requiring a click on the
extension's toolbar icon.

The extension disables WXT's startup window message. WXT still dispatches a
`CustomEvent` on `document` when the content script starts.

```mermaid
flowchart TD
    App[Prototype app] -->|Capture request| Content[App content script]
    Content -->|Capture request| Worker[Extension service worker]
    Worker -->|Capture visible tab| Chrome[Chrome]
    Chrome -->|Viewport PNG| Worker
    Worker -->|PNG| Content
    Content -->|Reply to requesting page| App
    App -->|Crop to visible item frame| Mark[Mark picture]
```
