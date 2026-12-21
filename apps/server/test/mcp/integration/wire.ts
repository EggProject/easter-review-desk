import { Predicate } from "effect"

export const extensions = { "io.modelcontextprotocol/tasks": {} }

export type Rpc = (method: string, params?: object, capable?: boolean) => Promise<{ raw: unknown; id: number }>
export type Frame = Awaited<ReturnType<Rpc>>

export function body({ raw }: Frame) {
  if (!Predicate.hasProperty(raw, "result")) throw new Error(JSON.stringify(raw))
  return raw.result
}
