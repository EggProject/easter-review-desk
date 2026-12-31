// Issue lines 464 and 466: the apron plus of r-cart-html, marked with this note.
export const markKey = "r-cart-html"
export const apronPlus = '#row-apron [data-step="1"]'
export const markNote = "Ez a gomb mobilon túl kicsi."

// Issue line 199: the own mark gets a new note and color, which must keep its anchor and picture.
export const markEdit = { note: "Ez a gomb mobilon is túl kicsi.", color: "Zöld" } as const

// Issue line 189: the closed state comes from a real decision in the panel.
export const markDecision = { option: "Rendben van így", note: "A kosár gombjai rendben.", button: "Elfogadom" } as const

// Issue line 200: unsaved comment and decision text around the two enlarged HTML variant windows.
export const variantKey = "r-cart-layout-html"
export const unsaved = { comment: "Ez a hozzászólás még nincs elküldve.", decision: "Ez a döntési szöveg még nincs mentve." } as const
