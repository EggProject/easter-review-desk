// The message names what failed, so the check prints it to the user unchanged.
export class InstallError extends Error {
  override readonly name = "InstallError"
}

export function describeFailure(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
