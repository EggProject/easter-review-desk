import { claimProfile } from "../../../src/window/control/ownership.ts"

const profile = process.argv[2]
const release = profile && claimProfile(profile)
if (!release) throw new Error("Could not reserve the profile")
process.stdin.once("end", release)
console.log("claimed")
process.stdin.resume()
