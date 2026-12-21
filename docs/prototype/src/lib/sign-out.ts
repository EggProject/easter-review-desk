import { createContext } from "react"

export const SignOut = createContext<() => void>(() => {
  throw new Error("Missing sign-out provider")
})
