import type { ServerAddressStorage } from "@easter-review-desk/extension-sign-in/address-storage"
import { Options } from "../src/screens/options/options.tsx"

const storage: ServerAddressStorage = {
  get: () => Promise.resolve({}),
  set: () => Promise.resolve(),
}

export function ReferenceOptions() {
  return <Options storage={storage} />
}
