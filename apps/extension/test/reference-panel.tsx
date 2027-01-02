import type { PanelSnapshot } from "@easter-review-desk/tab-drafts/tab-drafts"
import { choices, exampleMark, panelState, submissionsUrl } from "@easter-review-desk/test-fixtures/browser/extension-screens-samples"
import { useState } from "react"
import { Panel } from "../src/screens/sidepanel/panel.tsx"

export function ReferencePanel() {
  const { tab, needsReload, sending, missingAddress } = panelState()
  const [values, setValues] = useState<Omit<PanelSnapshot, "actions">>({
    tab, marks: [exampleMark()], sessionId: "", issueKey: "",
    picking: false, changingMode: false, needsReload, sending,
  })
  const actions: PanelSnapshot["actions"] = {
    setSession: sessionId => { setValues(state => ({ ...state, sessionId })) },
    setIssue: issueKey => { setValues(state => ({ ...state, issueKey })) },
    togglePicking() {
      setValues(state => ({ ...state, picking: !state.picking }))
      return Promise.resolve()
    },
    reload() {
      setValues(state => ({ ...state, needsReload: false }))
      return Promise.resolve()
    },
    changeNote(id, note) {
      setValues(state => ({ ...state, marks: state.marks.map(item => item.mark.id === id ? { ...item, note } : item) }))
    },
    changeColor(id, color) {
      setValues(state => ({ ...state, marks: state.marks.map(item => item.mark.id === id ? { ...item, color } : item) }))
    },
    remove(id) {
      setValues(state => ({ ...state, marks: state.marks.filter(item => item.mark.id !== id), status: undefined }))
    },
    submit() {
      setValues(state => ({ ...state, marks: [], status: { kind: "success", submissionsUrl } }))
      return Promise.resolve()
    },
  }
  return <Panel
    draft={{ ...values, actions }}
    choices={choices}
    choicesError={missingAddress ? { _tag: "MissingDeskAddress" } : undefined}
  />
}
