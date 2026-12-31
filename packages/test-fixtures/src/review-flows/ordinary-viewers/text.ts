export const szoveg = {
  filename: "szoveg.png",
  sample: "r-shipping-text",
  titles: ["Jelenlegi szöveg", "Javasolt szöveg"],
} as const

export const jelolesSzoveg = {
  ...szoveg,
  filename: "jeloles-szoveg.png",
  sentence: "A szállítás díja a rendelés értékétől függ.",
  action: "Megjelölés M",
} as const
