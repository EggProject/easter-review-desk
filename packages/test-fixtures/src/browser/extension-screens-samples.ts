export const deskAddress = "https://desk.example.com"
export const accountName = "Ada Example"
export const choices = { sessions: ["Alpha", "Beta"], issues: ["RD-1", "RD-2"] }
export const submissionsUrl = deskAddress + "/submissions"
export const exampleTab = {
  id: 42, windowId: 7, url: "https://example.com/overview", title: "Overview", restricted: false,
}

export function panelState() {
  const state = new URLSearchParams(location.search).get("state")
  return {
    tab: { ...exampleTab, restricted: state === "restricted" },
    needsReload: state === "reload",
    sending: state === "sending",
    missingAddress: state === "missing",
  }
}

export function exampleMark() {
  const box = { x: 0.125, y: 0.25, w: 0.5, h: 0.375 }
  return {
    mark: {
      id: "mark-a", kind: "area", selector: "main", text: "", ...box, fractions: box,
    },
    width: 128,
    height: 128,
    dataUrl: "/icon/128.png",
    color: "blue",
    note: "A",
  } as const
}
