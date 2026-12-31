import { createElement, type ComponentType } from "react"
import { DeskProvider, type DeskProviderProps } from "../lib/desk-context.ts"
import { LeaveGuardProvider, type LeaveDialogProps } from "./review/leave-guard.ts"

export function AppProviders({ dialog, children, ...desk }: DeskProviderProps & {
  dialog: ComponentType<LeaveDialogProps>
}) {
  return createElement(DeskProvider, {
    ...desk,
    children: createElement(LeaveGuardProvider, { dialog, children }),
  })
}
