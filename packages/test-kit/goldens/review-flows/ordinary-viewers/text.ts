export const sessions = { "s-coord": "koordinátor" }

/** Computed styles of the struck deletions and unmarked additions in the prototype, with the EggProject foreground measured for #127. */
export const diff = {
  removed: {
    count: 5, inside: true, line: ["line-through"], decoration: ["solid"],
    color: ["oklch(0.577 0.245 27.325)"], background: ["oklab(0.577 0.217662 0.112464 / 0.3)"],
  },
  added: {
    count: 7, inside: true, line: ["none"], decoration: ["solid"],
    color: ["rgb(10, 18, 48)"], background: ["oklab(0.627 -0.166662 0.0992956 / 0.3)"],
  },
}
