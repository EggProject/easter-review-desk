/** Natural pixel sizes of the prototype's own SVG pictures, measured from the loaded prototype page. */
export const natural: Record<string, { width: number; height: number }> = {
  "picture-2.svg": { width: 390, height: 1160 },
  "picture-7.svg": { width: 390, height: 1160 },
  "picture-11.svg": { width: 390, height: 593 },
  "picture-13.svg": { width: 390, height: 515 },
}

/** The slider's midpoint and the moved divider, as a percentage of the comparison width. */
export const slider = { midpoint: 50, moved: 25 }

/** The mark drawn on the Utána picture, as the pointer coordinates give it (percent strings of the draft frame). */
export const draft = { left: "10%", top: "50%", width: "52%", height: "8%" }

/** The tight rectangle of the session label glyphs in each original prototype capture, in device pixels. */
export const badge: Record<string, { x: number; y: number; width: number; height: number }> = {
  "keppar-huzo.png": { x: 1123, y: 219, width: 123, height: 17 },
  "keppar-kulonbseg.png": { x: 1123, y: 219, width: 123, height: 17 },
  "figyelmeztetes.png": { x: 1195, y: 219, width: 124, height: 17 },
  "keppar-mobil.png": { x: 244, y: 267, width: 122, height: 17 },
  "jeloles-szin.png": { x: 1123, y: 219, width: 123, height: 17 },
}

/** The phone sheet replaces the prototype's inline controls. Both pictures move up by the same amount. */
export const mobileSheet = {
  prototypePictureTop: 532,
  pictureTop: 388,
  toolbarHeight: 100,
  thumbHeight: 435.171875,
}
