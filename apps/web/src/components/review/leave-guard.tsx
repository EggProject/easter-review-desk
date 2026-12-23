import { useTranslation } from "@easter-review-desk/i18n/runtime"
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { useDesk } from "@/lib/desk-context"
import {
  combineReports,
  focusToReturn,
  leaveResult,
  type DraftReport,
  type GuardState,
  type LeaveFrom,
} from "@/lib/leave-guard"
import type { Screen } from "@/lib/types"

function createStore() {
  const reports = new Map<string, DraftReport>()
  const listeners = new Set<() => void>()
  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    snapshot: () => combineReports(reports.values()),
    reports: () => reports.values(),
    report: (id: string, value: DraftReport) => {
      if (value === null) reports.delete(id)
      else reports.set(id, value)
      listeners.forEach((listener) => {
        listener()
      })
    },
  }
}

type Store = ReturnType<typeof createStore>
type Guard = {
  state: GuardState
  asking: boolean
  leave: (action: () => void, from: LeaveFrom) => void
  openScreen: (screen: Screen, before?: () => void) => void
  store: Store
}
const Context = createContext<Guard | null>(null)

function sameScreen(a: Screen, b: Screen) {
  if (a.name !== b.name) return false
  if (a.name === "review" && b.name === "review")
    return a.reviewId === b.reviewId
  return true
}

export function LeaveGuardProvider({ children }: { children: ReactNode }) {
  const { openScreen: deskOpenScreen, state: deskState } = useDesk()
  const [store] = useState(createStore)
  const state = useSyncExternalStore(
    store.subscribe,
    store.snapshot,
    store.snapshot
  )
  const [asking, setAsking] = useState(false)
  const pending = useRef<(() => void) | null>(null)
  const opener = useRef<HTMLElement | null>(null)
  const lastFocus = useRef<HTMLElement | null>(null)
  useEffect(() => {
    const remember = (event: FocusEvent) => {
      if (event.target instanceof HTMLElement) lastFocus.current = event.target
    }
    document.addEventListener("focusin", remember)
    return () => {
      document.removeEventListener("focusin", remember)
    }
  }, [])
  const leave = useCallback(
    (action: () => void, from: LeaveFrom) => {
      const result = leaveResult(store.reports(), from)
      if (result === "go") action()
      if (result === "ask") {
        pending.current = action
        opener.current = focusToReturn(
          document.activeElement instanceof HTMLElement
            ? document.activeElement
            : null,
          document.body,
          lastFocus.current
        )
        setAsking(true)
      }
    },
    [store]
  )
  const openScreen = useCallback(
    (screen: Screen, before?: () => void) => {
      const action = () => {
        deskOpenScreen(screen, before)
      }
      if (sameScreen(deskState.screen, screen)) action()
      else leave(action, "screen")
    },
    [deskOpenScreen, deskState.screen, leave]
  )
  function close() {
    pending.current = null
    setAsking(false)
  }
  const confirmed = useRef<(() => void) | null>(null)
  function discard() {
    confirmed.current = pending.current
    close()
  }
  // The action runs once the question has closed and given the focus back, so that a dialog the action closes can return the focus to its own opener.
  function closed() {
    const action = confirmed.current
    confirmed.current = null
    action?.()
  }
  return (
    <Context.Provider value={{ state, asking, leave, openScreen, store }}>
      {children}
      <LeaveDialog
        asking={asking}
        close={close}
        closed={closed}
        discard={discard}
        opener={opener}
      />
    </Context.Provider>
  )
}

function LeaveDialog({
  asking,
  close,
  closed,
  discard,
  opener,
}: {
  asking: boolean
  close: () => void
  closed: () => void
  discard: () => void
  opener: React.RefObject<HTMLElement | null>
}) {
  const { t } = useTranslation("web")
  return (
    <AlertDialog
      open={asking}
      onOpenChange={(open) => {
        if (!open) close()
      }}
      onOpenChangeComplete={(open) => {
        if (!open) closed()
      }}
    >
      <AlertDialogContent
        finalFocus={() =>
          opener.current?.isConnected ? opener.current : undefined
        }
      >
        <AlertDialogHeader>
          <AlertDialogTitle>{t("leave.title")}</AlertDialogTitle>
          <AlertDialogDescription>
            {t("leave.description")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("leave.stay")}</AlertDialogCancel>
          <AlertDialogAction onClick={discard}>{t("leave.discard")}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

export function useOptionalLeaveGuard() {
  return useContext(Context)
}

export function useLeaveGuard() {
  const context = useContext(Context)
  if (!context) throw new Error("Leave guard provider is missing")
  return context
}

export function useReportDraft(value: DraftReport) {
  const { store } = useLeaveGuard()
  const id = useId()
  useEffect(() => {
    store.report(id, value)
    return () => {
      store.report(id, null)
    }
  }, [store, id, value])
}
