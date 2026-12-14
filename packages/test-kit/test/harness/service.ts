import { Context } from "effect"

export const SampleService = Context.Reference<string>("test-kit/SampleService", {
  defaultValue: () => "original",
})
