// Turbo stores this report with the result of a suite, and GitHub verifies it before it skips the job of the suite.
export function browserReport(suite: string) {
  return `packages/test-kit/.turbo/browser-report-${suite}.json`
}

// Set while GitHub asks the cache: a suite that the cache does not hold ends at once without a report and runs in its own job.
export const reuseVariable = "REVIEW_DESK_BROWSER_REUSE"
