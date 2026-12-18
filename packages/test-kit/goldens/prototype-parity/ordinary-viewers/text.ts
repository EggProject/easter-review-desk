export const sessions = { "s-coord": "koordinátor" }

export const rectangles = {
  "szoveg.png": [{ x: 1043, y: 219, width: 129, height: 17 }],
  "jeloles-szoveg.png": [{ x: 1043, y: 219, width: 129, height: 17 }],
}

/** Computed styles of the struck deletions and unmarked additions in the prototype, with their counts. */
export const diff = {
  removed: {
    count: 5, inside: true, line: ["line-through"], decoration: ["solid"],
    color: ["oklch(0.577 0.245 27.325)"], background: ["oklab(0.577 0.217662 0.112464 / 0.3)"],
  },
  added: {
    count: 7, inside: true, line: ["none"], decoration: ["solid"],
    color: ["oklch(0.145 0 0)"], background: ["oklab(0.627 -0.166662 0.0992956 / 0.3)"],
  },
}
