export function submissionServerOptions(args: readonly string[]) {
  const [folder, mode] = args
  if (!folder || (mode !== "seed" && mode !== "restart")) throw new Error("Expected a store folder and startup mode")
  return { folder, seed: mode === "seed" }
}
