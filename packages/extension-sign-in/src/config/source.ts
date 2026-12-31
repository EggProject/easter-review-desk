// WXT maps @ to srcDir. Resolve the same TypeScript wildcard for Vitest.
export function sourceDirectory(paths: { "@/*": readonly string[] }) {
  const [target] = paths["@/*"]
  if (!target?.endsWith("/*")) throw new Error("Missing extension source alias")
  return target.slice(0, -2)
}
