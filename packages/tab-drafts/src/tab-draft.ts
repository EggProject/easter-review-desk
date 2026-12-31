import type { MarkColor } from "@easter-review-desk/domain-schemas/mark"
import type { DeskConnection } from "@easter-review-desk/extension-sign-in/extension-sign-in"
import type { DeskFailure } from "@easter-review-desk/extension-sign-in/desk-failure"
import type { CaptureRequest, LiveMark } from "@easter-review-desk/page-capture/messages"
import { defaultMarkColor, type PanelMessage } from "@easter-review-desk/page-capture/panel-message"
import { pictureSize } from "@easter-review-desk/page-capture/picture-size"
import { requestPicture } from "@easter-review-desk/page-capture/request-picture"
import { connectionChanged } from "./live/submit/failure.ts"
import { submissionRequest, type SubmissionMark } from "./live/submit/request.ts"
import { submitToDesk } from "./live/submit/send.ts"

export interface ActiveTab {
  id: number
  windowId: number
  url: string | undefined
  title: string
  restricted: boolean
}

interface TabPort {
  disconnect(): void
  onDisconnect: { addListener(listener: () => void): void }
}

export interface DraftActions {
  connection: DeskConnection
  readonly sendToTab: (tabId: number, message: PanelMessage, documentId?: string) => Promise<boolean>
  connect(tabId: number, documentId?: string): TabPort
  reload(tabId: number): Promise<void>
  readonly capture: (request: CaptureRequest) => Promise<unknown>
}

type SubmissionStatus =
  | { kind: "success"; submissionsUrl: string }
  | { kind: "error"; failure: DeskFailure }

interface Draft {
  tab: ActiveTab
  marks: readonly SubmissionMark[]
  sessionId: string
  issueKey: string
  picking: boolean
  changingMode: boolean
  needsReload: boolean
  pendingMark?: string | undefined
  sending: boolean
  status?: SubmissionStatus | undefined
  drawingError?: "CaptureFailed" | "ReloadFailed" | undefined
}

const noTargets = { sessionId: "", issueKey: "" }

// Each tab owns its port and pending work. A result always updates the draft
// that started it, even when the panel has since switched to a different tab.
export function createTabDraft(tab: ActiveTab, browser: DraftActions, changed: () => void) {
  const { sendToTab } = browser
  let draft: Draft = {
    tab, marks: [], ...noTargets, picking: false, changingMode: false, needsReload: false, sending: false,
  }
  let port: TabPort | undefined
  let restoredDocument: string | undefined
  let closed = false
  const isClosed = () => closed
  let modeRequest = 0
  let deskRevision = 0

  function update(patch: Partial<Draft>) {
    if (isClosed()) return
    draft = { ...draft, ...patch }
    changed()
  }

  function cancelPicking() {
    modeRequest++
    update({ picking: false, changingMode: false })
  }

  function pause() {
    if (!draft.picking && !draft.changingMode) return
    void sendToTab(tab.id, { live: "mode", picking: false })
    cancelPicking()
  }

  function connect(documentId?: string) {
    const previous = port
    const connection = browser.connect(tab.id, documentId)
    port = connection
    previous?.disconnect()
    connection.onDisconnect.addListener(() => {
      if (port !== connection) return
      port = undefined
      cancelPicking()
    })
  }

  function sendOverlay(documentId: string) {
    const marks = draft.marks.map(({ mark: { id, selector, fractions }, color }) => ({ id, selector, fractions, color }))
    return sendToTab(tab.id, { live: "restore", marks }, documentId)
  }

  function restore(documentId: string) {
    if (draft.needsReload) update({ needsReload: false, drawingError: undefined })
    if (draft.marks.length === 0 && !draft.pendingMark) return
    restoredDocument = documentId
    cancelPicking()
    connect(documentId)
    void sendOverlay(documentId)
  }

  async function togglePicking() {
    if (isClosed() || tab.restricted || draft.sending || draft.changingMode) return
    const request = ++modeRequest
    const picking = !draft.picking
    update({ changingMode: true, drawingError: undefined })
    const delivered = await sendToTab(tab.id, { live: "mode", picking })
    if (request !== modeRequest) return
    if (delivered && picking && !port) connect()
    update({ picking: delivered && picking, needsReload: !delivered, changingMode: false })
  }

  async function capture(mark: LiveMark) {
    if (draft.pendingMark === mark.id || draft.marks.some(item => item.mark.id === mark.id)) return
    const discard = () => sendToTab(tab.id, { live: "discarded", id: mark.id })
    if (isClosed() || draft.sending || draft.pendingMark !== undefined || (!draft.picking && !draft.changingMode)) {
      await discard()
      return
    }
    const originalDocument = restoredDocument
    update({ pendingMark: mark.id, drawingError: undefined })
    const dataUrl = await requestPicture(tab.id, browser.capture)
    if (dataUrl === undefined || isClosed()) {
      update({ pendingMark: undefined, drawingError: "CaptureFailed" })
      await discard()
      return
    }
    const size = await pictureSize(dataUrl)
    if (isClosed()) {
      await discard()
      return
    }
    update({
      pendingMark: undefined,
      marks: [...draft.marks, { mark, dataUrl, color: defaultMarkColor, note: "", ...size }],
      status: undefined,
    })
    // The replacement document never saw the selection that started this picture.
    if (restoredDocument && restoredDocument !== originalDocument) await sendOverlay(restoredDocument)
    else await sendToTab(tab.id, { live: "accepted", id: mark.id })
  }

  async function submit() {
    const { marks, sessionId, issueKey, tab: { title, url } } = draft
    if (isClosed() || url === undefined || draft.sending || draft.pendingMark !== undefined || marks.length === 0) return
    const revision = deskRevision
    pause()
    update({ sending: true, status: undefined })
    const outcome = await submitToDesk(browser.connection, submissionRequest({
      pageUrl: url, pageTitle: title, marks, sessionId, issueKey,
    }), fetch, () => !isClosed() && revision === deskRevision)
    if (isClosed()) return
    if (outcome.ok) {
      void sendToTab(tab.id, { live: "clear" })
      update({
        ...noTargets, marks: [], sending: false, drawingError: undefined,
        status: { kind: "success", submissionsUrl: outcome.submissionsUrl },
      })
    } else {
      const failure = revision === deskRevision ? outcome.failure : connectionChanged
      update({ sending: false, status: { kind: "error", failure } })
    }
  }

  const actions = {
    submit,
    togglePicking,
    async reload() {
      try {
        await browser.reload(tab.id)
        update({ needsReload: false, drawingError: undefined })
      } catch {
        update({ drawingError: "ReloadFailed" })
      }
    },
    setSession(sessionId: string) { update({ sessionId }) },
    setIssue(issueKey: string) { update({ issueKey }) },
    changeNote(id: string, note: string) {
      update({ marks: draft.marks.map(item => item.mark.id === id ? { ...item, note } : item) })
    },
    changeColor(id: string, color: MarkColor) {
      update({ marks: draft.marks.map(item => item.mark.id === id ? { ...item, color } : item) })
      void sendToTab(tab.id, { live: "color", id, color })
    },
    remove(id: string) {
      update({ marks: draft.marks.filter(item => item.mark.id !== id), status: undefined })
      void sendToTab(tab.id, { live: "remove", id })
    },
  }

  return {
    snapshot: () => ({ ...draft, actions }),
    restore,
    pause,
    capture,
    cancelPicking,
    setTitle(title: string) {
      if (title !== draft.tab.title) update({ tab: { ...tab, title } })
    },
    resetTargets() {
      deskRevision++
      update({ ...noTargets, status: undefined })
    },
    close() {
      if (draft.changingMode) pause()
      closed = true
      port?.disconnect()
      port = undefined
    },
  }
}

export type TabDraft = ReturnType<typeof createTabDraft>
export type PanelSnapshot = ReturnType<TabDraft["snapshot"]>
