// Exit codes for the repository configuration with @commitlint/cli 21.3.0
// and --no-color --strict. Git show adds a trailing record separator.
export const commitlintRecording = new Map<string, number>([
  ["fix(ci): preserve the user's resolution (#427)\n\nPull request #17", 0],
  ["missing type\n\nPull request #17", 3],
  ["chore(main): release 1.2.3\n\nPull request #17", 0],
  ["chore(main): release 1.2.3\n\nPull request #18", 0],
  ["chore(main): release 1.2.4\n\nPull request #17", 0],
  ["chore(main): release 1.2.4\n\nPull request #18", 0],
  ["chore(main): release 1.02.3\n\nPull request #17", 0],
  ["chore(main): release 1.02.3\n\nPull request #18", 0],
  ["chore(main): release 1.0.0\n\nPull request #17", 0],
  ["chore(main): release 1.0.0\n\nPull request #18", 0],
  ["feat(review): add review", 0],
  ["fix: retain the decision", 0],
  ["feat!: change the review format\n\nBREAKING CHANGE: clients must send a review ID", 0],
  ["docs: explain review intake\n\nDescribe how to submit a review.\nInclude the supported media types.", 0],
  ["forgot the commit type", 3],
  ["v1.2.3", 3],
  ["", 1],
  ["refactor: replace the removed file", 0],
])
