import { Context } from "effect"

export class SubmissionPrincipal extends Context.Service<SubmissionPrincipal, "desk" | "extension">()(
  "@easter-review-desk/identity/SubmissionPrincipal",
) {}
