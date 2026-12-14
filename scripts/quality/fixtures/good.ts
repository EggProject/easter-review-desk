interface Box<T> {
  value: T
}

type Result = { kind: "ok"; value: string } | { kind: "error"; message: string }

function isOk(result: Result): result is Extract<Result, { kind: "ok" }> {
  return result.kind === "ok"
}

export function describe(box: Box<Result>): string {
  const result = box.value
  if (isOk(result)) return result.value
  return result.message
}
