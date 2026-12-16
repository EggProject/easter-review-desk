import { claimProfile } from "../../../src/window/control/ownership.ts"

const profile = process.argv[2]
if (!profile) throw new Error("Missing profile path")
const release = claimProfile(profile)
release?.()
console.log(release ? "free" : "held")
