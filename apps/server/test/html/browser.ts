import { serveHtml } from "@easter-review-desk/test-fixtures/server/html/serve"
import { runMain } from "../../src/runtime/run-main.ts"
import { uploadBundle } from "./bundle.ts"
import { withHtmlListeners } from "./listeners.ts"

runMain(withHtmlListeners((folder, desk, html) =>
  serveHtml(desk, html, probeReviewId => uploadBundle(folder, desk, { probeReviewId }))))
