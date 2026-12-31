// An index that the list must have. A miss throws, and the fade replaces the crumple.
export function element<Item>(list: readonly Item[], index: number): Item {
  const item = list[index]
  if (item === undefined) throw new RangeError(String(index))
  return item
}
