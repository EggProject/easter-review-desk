// Lists of things that are near each other, in a grid that repeats every 32 cells. Things of far cells may share a list,
// so the distance decides. heads: the first thing of every cell. next: the thing that follows. -1 ends a list.
export const createCells = (things: number) => ({ heads: new Int32Array(1 << 15), next: new Int32Array(things) })
export const cellAt = (a: number, b: number, c: number) => (a & 31) << 10 | (b & 31) << 5 | c & 31
