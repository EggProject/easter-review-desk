// Measurements from the live prototype for the #533 extension checks.

export const bridge = {
  "dpr": 2,
  "frames": [
    {
      "width": 771,
      "dpr": 2,
      "frameWidth": 770.4375,
      "overflow": 0,
      "client": 772
    }
  ],
  "png": {
    "width": 2880,
    "height": 1800
  },
  "alerts": [
    0,
    0
  ],
  "picture": {
    "width": 1510,
    "height": 1238,
    "visible": 619
  }
} as const

export const history = {
  "sheet": {
    "text": "Döntés részletei\n\n{id}\n\nElfogadva\nElfogadom az újat\n\nAz első kör kosara rendben.\n\nKosár oldal: régi és új\n\nElfogadod az új kosár oldalt?\n\nTétel megnyitása",
    "images": 0
  },
  "marking": {
    "mark": {
      "n": "1",
      "note": "1\nAgent · Új\nHasonlítsd össze az új kosár összesítőjét a régivel.\nÖsszesen 17 970 Ft Tovább a pénztárhoz\n1280 px szélességen készült"
    },
    "drawingDisabled": true,
    "reason": "A jelöléshez bővítmény kell"
  }
} as const

export const scenes = {
  "html.png": {
    "documents": [
      {
        "width": 771,
        "dpr": 2,
        "title": "Kosár | Zöldpolc",
        "frameWidth": 770.4375
      }
    ],
    "widths": [
      "Illesztés",
      "390 px",
      "768 px",
      "1280 px"
    ],
    "newTab": 1,
    "tabs": [
      "Döntés",
      "Megjegyzések (1)",
      "Körök (1)",
      "Adatok"
    ],
    "alert": 1,
    "marks": [
      true,
      true
    ]
  },
  "html-ket-allapot.png": {
    "documents": [
      {
        "width": 376,
        "dpr": 2,
        "title": "Kosár | Zöldpolc",
        "frameWidth": 376.21875
      },
      {
        "width": 376,
        "dpr": 2,
        "title": "Kosár | Zöldpolc",
        "frameWidth": 376.21875
      }
    ],
    "widths": [
      "Illesztés",
      "390 px",
      "768 px",
      "1280 px"
    ],
    "newTab": 2,
    "tabs": [
      "Döntés",
      "Megjegyzések (1)",
      "Körök (1)",
      "Adatok"
    ],
    "alert": 1,
    "marks": [
      true
    ]
  }
} as const

export const exercises = {
  "html.png": {
    "tabs": [
      {
        "title": "Kosár | Zöldpolc",
        "sameAsFrame": true
      }
    ],
    "shared": [
      {
        "label": "390 px",
        "reads": [
          {
            "width": 390,
            "dpr": 2,
            "frameWidth": 390,
            "overflow": 0,
            "client": 772
          }
        ]
      },
      {
        "label": "768 px",
        "reads": [
          {
            "width": 768,
            "dpr": 2,
            "frameWidth": 768,
            "overflow": 0,
            "client": 772
          }
        ]
      },
      {
        "label": "1280 px",
        "reads": [
          {
            "width": 1280,
            "dpr": 2,
            "frameWidth": 1280,
            "overflow": 510,
            "client": 772
          }
        ]
      },
      {
        "label": "Illesztés",
        "reads": [
          {
            "width": 771,
            "dpr": 2,
            "frameWidth": 770.4375,
            "overflow": 0,
            "client": 772
          }
        ]
      }
    ],
    "layouts": [],
    // In EggProject the entire decision button is visible after the first wheel step (#127).
    "scrolls": {
      "toDecision": {
        "before": {
          "top": 0,
          "lower": 0
        },
        "after": {
          "top": 40,
          "lower": 0
        }
      },
      "toList": {
        "before": {
          "top": 40,
          "lower": 0
        },
        "after": {
          "top": 40,
          "lower": 40
        }
      }
    }
  },
  "html-ket-allapot.png": {
    "tabs": [
      {
        "title": "Kosár | Zöldpolc",
        "sameAsFrame": true
      },
      {
        "title": "Kosár | Zöldpolc",
        "sameAsFrame": true
      }
    ],
    "shared": [
      {
        "label": "390 px",
        "reads": [
          {
            "width": 390,
            "dpr": 2,
            "frameWidth": 390,
            "overflow": 14,
            "client": 378
          },
          {
            "width": 390,
            "dpr": 2,
            "frameWidth": 390,
            "overflow": 14,
            "client": 378
          }
        ]
      },
      {
        "label": "768 px",
        "reads": [
          {
            "width": 768,
            "dpr": 2,
            "frameWidth": 768,
            "overflow": 392,
            "client": 378
          },
          {
            "width": 768,
            "dpr": 2,
            "frameWidth": 768,
            "overflow": 392,
            "client": 378
          }
        ]
      },
      {
        "label": "1280 px",
        "reads": [
          {
            "width": 1280,
            "dpr": 2,
            "frameWidth": 1280,
            "overflow": 904,
            "client": 378
          },
          {
            "width": 1280,
            "dpr": 2,
            "frameWidth": 1280,
            "overflow": 904,
            "client": 378
          }
        ]
      },
      {
        "label": "Illesztés",
        "reads": [
          {
            "width": 376,
            "dpr": 2,
            "frameWidth": 376.21875,
            "overflow": 0,
            "client": 378
          },
          {
            "width": 376,
            "dpr": 2,
            "frameWidth": 376.21875,
            "overflow": 0,
            "client": 378
          }
        ]
      }
    ],
    "layouts": [
      {
        "label": "Egymás alatt",
        "reads": [
          {
            "width": 771,
            "dpr": 2,
            "frameWidth": 770.4375,
            "overflow": 0,
            "client": 772
          },
          {
            "width": 771,
            "dpr": 2,
            "frameWidth": 770.4375,
            "overflow": 0,
            "client": 772
          }
        ],
        "stacked": true,
        "sameColumn": true
      },
      {
        "label": "Egymás mellett",
        "reads": [
          {
            "width": 376,
            "dpr": 2,
            "frameWidth": 376.21875,
            "overflow": 0,
            "client": 378
          },
          {
            "width": 376,
            "dpr": 2,
            "frameWidth": 376.21875,
            "overflow": 0,
            "client": 378
          }
        ],
        "stacked": false,
        "sameColumn": false
      }
    ],
    "scrolls": {
      "toDecision": {
        "before": {
          "top": 0,
          "lower": 0
        },
        "after": {
          "top": 40,
          "lower": 0
        }
      },
      "toList": {
        "before": {
          "top": 0,
          "lower": 0
        },
        "after": {
          "top": 0,
          "lower": 40
        }
      }
    }
  }
} as const

export const variantCards = [
  {
    "text": "Összesítő jobb oldalt\nSzéles nézetben az összesítő külön oszlopba kerül a termékek jobb oldalán.\nJavasolt\nHTML mockup\nEzt választom\nNagyítás",
    "badges": [
      "Javasolt",
      "HTML mockup"
    ],
    "controls": [
      "Összesítő jobb oldalt: Ezt választom",
      "Összesítő jobb oldalt nagyítása"
    ],
    "frameTitle": "Összesítő jobb oldalt",
    "document": {
      "width": 344,
      "dpr": 2,
      "layout": "summary-right",
      "title": "Kosár | Zöldpolc",
      "frameWidth": 344.21875
    }
  },
  {
    "text": "Összesítő a sorok alatt\nAz összesítő a terméklista alatt jelenik meg.\nHTML mockup\nEzt választom\nNagyítás",
    "badges": [
      "HTML mockup"
    ],
    "controls": [
      "Összesítő a sorok alatt: Ezt választom",
      "Összesítő a sorok alatt nagyítása"
    ],
    "frameTitle": "Összesítő a sorok alatt",
    "document": {
      "width": 344,
      "dpr": 2,
      "layout": "summary-below",
      "title": "Kosár | Zöldpolc",
      "frameWidth": 344.21875
    }
  },
  {
    "text": "Összesítő rögzített sávban\nAz összesítő görgetés közben is látható a képernyő alján.\nHTML mockup\nEzt választom\nNagyítás",
    "badges": [
      "HTML mockup"
    ],
    "controls": [
      "Összesítő rögzített sávban: Ezt választom",
      "Összesítő rögzített sávban nagyítása"
    ],
    "frameTitle": "Összesítő rögzített sávban",
    "document": {
      "width": 344,
      "dpr": 2,
      "layout": "summary-sticky",
      "title": "Kosár | Zöldpolc",
      "frameWidth": 344.21875
    }
  }
] as const

export const revealedViews = [
  {
    "scrollX": 0,
    "scrollY": 433,
    "anchorInView": true
  },
  {
    "scrollX": 0,
    "scrollY": 0,
    "anchorInView": false
  },
  {
    "scrollX": 0,
    "scrollY": 0,
    "anchorInView": true
  }
] as const

export const variantWindows = [
  {
    "label": "Összesítő jobb oldalt",
    "pressed": [
      [
        "Összesítő jobb oldalt",
        "true"
      ],
      [
        "Összesítő a sorok alatt",
        "false"
      ],
      [
        "Összesítő rögzített sávban",
        "false"
      ]
    ],
    "widths": [
      {
        "item": "390 px",
        "read": {
          "width": 390,
          "dpr": 2,
          "layout": "summary-right",
          "title": "Kosár | Zöldpolc",
          "frameWidth": 390
        }
      },
      {
        "item": "Illesztés",
        "read": {
          "width": 862,
          "dpr": 2,
          "layout": "summary-right",
          "title": "Kosár | Zöldpolc",
          "frameWidth": 862
        }
      },
      {
        "item": "768 px",
        "read": {
          "width": 768,
          "dpr": 2,
          "layout": "summary-right",
          "title": "Kosár | Zöldpolc",
          "frameWidth": 768
        }
      },
      {
        "item": "1280 px",
        "read": {
          "width": 1280,
          "dpr": 2,
          "layout": "summary-right",
          "title": "Kosár | Zöldpolc",
          "frameWidth": 1280
        }
      }
    ],
    "tab": {
      "title": "Kosár | Zöldpolc",
      "text": "Zöldpolc\nKosár\nKerámia bögre\n3 490 Ft / db\n−\n1\ndb\n+\n3 490 Ft\nLenvászon kötény\n8 990 Ft / db\n−\n1\ndb\n+\n8 990 Ft\nBambusz vágódeszka\n5 490 Ft / db\n−\n1\ndb\n+\n5 490 Ft\n\nÖsszesen\n17 970 Ft\n\nTovább a pénztárhoz"
    },
    "layout": "summary-right"
  },
  {
    "label": "Összesítő a sorok alatt",
    "pressed": [
      [
        "Összesítő jobb oldalt",
        "false"
      ],
      [
        "Összesítő a sorok alatt",
        "true"
      ],
      [
        "Összesítő rögzített sávban",
        "false"
      ]
    ],
    "widths": [
      {
        "item": "390 px",
        "read": {
          "width": 390,
          "dpr": 2,
          "layout": "summary-below",
          "title": "Kosár | Zöldpolc",
          "frameWidth": 390
        }
      },
      {
        "item": "Illesztés",
        "read": {
          "width": 862,
          "dpr": 2,
          "layout": "summary-below",
          "title": "Kosár | Zöldpolc",
          "frameWidth": 862
        }
      },
      {
        "item": "768 px",
        "read": {
          "width": 768,
          "dpr": 2,
          "layout": "summary-below",
          "title": "Kosár | Zöldpolc",
          "frameWidth": 768
        }
      },
      {
        "item": "1280 px",
        "read": {
          "width": 1280,
          "dpr": 2,
          "layout": "summary-below",
          "title": "Kosár | Zöldpolc",
          "frameWidth": 1280
        }
      }
    ],
    "tab": {
      "title": "Kosár | Zöldpolc",
      "text": "Zöldpolc\nKosár\nKerámia bögre\n3 490 Ft / db\n−\n1\ndb\n+\n3 490 Ft\nLenvászon kötény\n8 990 Ft / db\n−\n1\ndb\n+\n8 990 Ft\nBambusz vágódeszka\n5 490 Ft / db\n−\n1\ndb\n+\n5 490 Ft\n\nÖsszesen\n17 970 Ft\n\nTovább a pénztárhoz"
    },
    "layout": "summary-below"
  },
  {
    "label": "Összesítő rögzített sávban",
    "pressed": [
      [
        "Összesítő jobb oldalt",
        "false"
      ],
      [
        "Összesítő a sorok alatt",
        "false"
      ],
      [
        "Összesítő rögzített sávban",
        "true"
      ]
    ],
    "widths": [
      {
        "item": "390 px",
        "read": {
          "width": 390,
          "dpr": 2,
          "layout": "summary-sticky",
          "title": "Kosár | Zöldpolc",
          "frameWidth": 390
        }
      },
      {
        "item": "Illesztés",
        "read": {
          "width": 862,
          "dpr": 2,
          "layout": "summary-sticky",
          "title": "Kosár | Zöldpolc",
          "frameWidth": 862
        }
      },
      {
        "item": "768 px",
        "read": {
          "width": 768,
          "dpr": 2,
          "layout": "summary-sticky",
          "title": "Kosár | Zöldpolc",
          "frameWidth": 768
        }
      },
      {
        "item": "1280 px",
        "read": {
          "width": 1280,
          "dpr": 2,
          "layout": "summary-sticky",
          "title": "Kosár | Zöldpolc",
          "frameWidth": 1280
        }
      }
    ],
    "tab": {
      "title": "Kosár | Zöldpolc",
      "text": "Zöldpolc\nKosár\nKerámia bögre\n3 490 Ft / db\n−\n1\ndb\n+\n3 490 Ft\nLenvászon kötény\n8 990 Ft / db\n−\n1\ndb\n+\n8 990 Ft\nBambusz vágódeszka\n5 490 Ft / db\n−\n1\ndb\n+\n5 490 Ft\n\nÖsszesen\n17 970 Ft\n\nTovább a pénztárhoz"
    },
    "layout": "summary-sticky"
  }
] as const

export const submissions = {
  "bekuldesek.png": {
    "screen": {
      "counter": "2",
      "groups": [
        {
          "heading": "Nem hozzárendelt (2)",
          "cards": [
            {
              "title": "Kosár",
              "url": "https://shop.example/kosar",
              "sent": "Beküldve: 25 perce",
              "notes": [
                "A termék ára nehezen olvasható."
              ],
              "pictures": [
                {
                  "width": 390,
                  "height": 486,
                  "x": 0.69,
                  "y": 0.275,
                  "w": 0.19,
                  "h": 0.07
                }
              ],
              "badges": [],
              "buttons": [
                "Hozzárendelés"
              ]
            },
            {
              "title": "Pénztár",
              "url": "https://shop.example/penztar",
              "sent": "Beküldve: 1 órája",
              "notes": [
                "Az e-mail mező címkéje túl közel van a mezőhöz.",
                "A szállítási díj nem elég feltűnő."
              ],
              "pictures": [
                {
                  "width": 390,
                  "height": 593,
                  "x": 0.05,
                  "y": 0.238,
                  "w": 0.9,
                  "h": 0.12
                },
                {
                  "width": 390,
                  "height": 339,
                  "x": 0.69,
                  "y": 0.465,
                  "w": 0.175,
                  "h": 0.09
                }
              ],
              "badges": [],
              "buttons": [
                "Hozzárendelés"
              ]
            }
          ]
        },
        {
          "heading": "Hozzárendelt (1)",
          "cards": [
            {
              "title": "Termékek",
              "url": "https://shop.example/termekek",
              "sent": "Beküldve: 2 órája",
              "notes": [
                "A termékkártyán túl kicsi az ár."
              ],
              "pictures": [
                {
                  "width": 390,
                  "height": 1160,
                  "x": 0.065,
                  "y": 0.268,
                  "w": 0.18,
                  "h": 0.031
                }
              ],
              "badges": [
                "s-coord",
                "SHOP-101"
              ],
              "buttons": []
            }
          ]
        }
      ]
    },
    "dialog": null
  },
  "bekuldesek-hozzarendeles.png": {
    "screen": {
      "counter": "2",
      "groups": [
        {
          "heading": "Nem hozzárendelt (2)",
          "cards": [
            {
              "title": "Kosár",
              "url": "https://shop.example/kosar",
              "sent": "Beküldve: 25 perce",
              "notes": [
                "A termék ára nehezen olvasható."
              ],
              "pictures": [
                {
                  "width": 390,
                  "height": 486,
                  "x": 0.69,
                  "y": 0.275,
                  "w": 0.19,
                  "h": 0.07
                }
              ],
              "badges": [],
              "buttons": [
                "Hozzárendelés"
              ]
            },
            {
              "title": "Pénztár",
              "url": "https://shop.example/penztar",
              "sent": "Beküldve: 1 órája",
              "notes": [
                "Az e-mail mező címkéje túl közel van a mezőhöz.",
                "A szállítási díj nem elég feltűnő."
              ],
              "pictures": [
                {
                  "width": 390,
                  "height": 593,
                  "x": 0.05,
                  "y": 0.238,
                  "w": 0.9,
                  "h": 0.12
                },
                {
                  "width": 390,
                  "height": 339,
                  "x": 0.69,
                  "y": 0.465,
                  "w": 0.175,
                  "h": 0.09
                }
              ],
              "badges": [],
              "buttons": [
                "Hozzárendelés"
              ]
            }
          ]
        },
        {
          "heading": "Hozzárendelt (1)",
          "cards": [
            {
              "title": "Termékek",
              "url": "https://shop.example/termekek",
              "sent": "Beküldve: 2 órája",
              "notes": [
                "A termékkártyán túl kicsi az ár."
              ],
              "pictures": [
                {
                  "width": 390,
                  "height": 1160,
                  "x": 0.065,
                  "y": 0.268,
                  "w": 0.18,
                  "h": 0.031
                }
              ],
              "badges": [
                "s-coord",
                "SHOP-101"
              ],
              "buttons": []
            }
          ]
        }
      ]
    },
    "dialog": {
      "title": "Mihez tartozik?",
      "description": "Beküldés: Kosár. Válassz munkamenetet, issue-t vagy mindkettőt. Az egyik is elég.",
      "session": "Nincs megadva",
      "issue": "Nincs megadva",
      "save": false,
      "placeholders": 0
    }
  }
} as const

export const assignment = {
  "filled": {
    "title": "Mihez tartozik?",
    "description": "Beküldés: Kosár. Válassz munkamenetet, issue-t vagy mindkettőt. Az egyik is elég.",
    "session": "s-w27",
    "issue": "SHOP-101",
    "save": true,
    "placeholders": 0
  },
  "screen": {
    "counter": "1",
    "groups": [
      {
        "heading": "Nem hozzárendelt (1)",
        "cards": [
          {
            "title": "Pénztár",
            "url": "https://shop.example/penztar",
            "sent": "Beküldve: 1 órája",
            "notes": [
              "Az e-mail mező címkéje túl közel van a mezőhöz.",
              "A szállítási díj nem elég feltűnő."
            ],
            "pictures": [
              {
                "width": 390,
                "height": 593,
                "x": 0.05,
                "y": 0.238,
                "w": 0.9,
                "h": 0.12
              },
              {
                "width": 390,
                "height": 339,
                "x": 0.69,
                "y": 0.465,
                "w": 0.175,
                "h": 0.09
              }
            ],
            "badges": [],
            "buttons": [
              "Hozzárendelés"
            ]
          }
        ]
      },
      {
        "heading": "Hozzárendelt (2)",
        "cards": [
          {
            "title": "Kosár",
            "url": "https://shop.example/kosar",
            "sent": "Beküldve: 25 perce",
            "notes": [
              "A termék ára nehezen olvasható."
            ],
            "pictures": [
              {
                "width": 390,
                "height": 486,
                "x": 0.69,
                "y": 0.275,
                "w": 0.19,
                "h": 0.07
              }
            ],
            "badges": [
              "s-w27",
              "SHOP-101"
            ],
            "buttons": []
          },
          {
            "title": "Termékek",
            "url": "https://shop.example/termekek",
            "sent": "Beküldve: 2 órája",
            "notes": [
              "A termékkártyán túl kicsi az ár."
            ],
            "pictures": [
              {
                "width": 390,
                "height": 1160,
                "x": 0.065,
                "y": 0.268,
                "w": 0.18,
                "h": 0.031
              }
            ],
            "badges": [
              "s-coord",
              "SHOP-101"
            ],
            "buttons": []
          }
        ]
      }
    ]
  },
  "focus": "Hozzárendelt (2)"
} as const

export const ownMarks = {
  "before": [
    {
      "n": "1",
      "author": "Agent",
      "edit": false,
      "remove": false
    },
    {
      "n": "2",
      "author": "Agent",
      "edit": false,
      "remove": false
    },
    {
      "n": "3",
      "author": "Te",
      "edit": true,
      "remove": true
    }
  ],
  "after": {
    "rows": [
      {
        "n": "1",
        "author": "Agent",
        "edit": false,
        "remove": false
      },
      {
        "n": "2",
        "author": "Agent",
        "edit": false,
        "remove": false
      },
      {
        "n": "3",
        "author": "Te",
        "edit": true,
        "remove": true
      }
    ],
    "badge": "oklch(0.627 0.194 149.214)"
  },
  "dialogs": 0,
  "cleared": 0,
  "deleted": [
    {
      "n": "1",
      "author": "Agent",
      "edit": false,
      "remove": false
    },
    {
      "n": "2",
      "author": "Agent",
      "edit": false,
      "remove": false
    }
  ],
  "pictures": []
} as const

export const enlarged = {
  "closings": [
    {
      "title": "Összesítő jobb oldalt",
      "open": 0,
      "question": []
    },
    {
      "title": "Összesítő a sorok alatt",
      "open": 0,
      "question": []
    }
  ],
  "kept": {
    "comment": "Ez a hozzászólás még nincs elküldve.",
    "decision": "Ez a döntési szöveg még nincs mentve."
  }
} as const

export const markCapture = {
  "sha256": "44d23e6ec378a47d212b58607812978f6784529ffc89f17cfee11e8f43396550",
  "title": "3. jelölés képe"
} as const

// The badge and its containers measured in EggProject with Roboto at DPR 2 for #127.
export const variantPill = {
  "text": "s-w22",
  "boxes": [
    {
      "tag": "SPAN",
      "slot": "badge",
      "x": 524.859375,
      "y": 104,
      "width": 50.8046875,
      "height": 20
    },
    {
      "tag": "DIV",
      "slot": null,
      "x": 367.609375,
      "y": 104,
      "width": 878.875,
      "height": 20
    },
    {
      "tag": "DIV",
      "slot": null,
      "x": 367.609375,
      "y": 72,
      "width": 878.875,
      "height": 52
    },
    {
      "tag": "HEADER",
      "slot": null,
      "x": 256,
      "y": 56,
      "width": 1184,
      "height": 84
    },
    {
      "tag": "SECTION",
      "slot": null,
      "x": 256,
      "y": 56,
      "width": 1184,
      "height": 844
    },
    {
      "tag": "DIV",
      "slot": null,
      "x": 256,
      "y": 0,
      "width": 1184,
      "height": 900
    }
  ],
  "style": {
    "display": "flex",
    "width": "50.8047px",
    "height": "20px",
    "padding": "2px 8px",
    "border": "1px solid rgb(220, 213, 195)",
    "border-radius": "36px",
    "background-color": "rgba(0, 0, 0, 0)",
    "color": "rgb(10, 18, 48)",
    "font-family": "Roboto, -apple-system, BlinkMacSystemFont, system-ui, sans-serif",
    "font-size": "12px",
    "font-weight": "500",
    "line-height": "16px",
    "letter-spacing": "normal",
    "transform": "none",
    "transition": "0.15s cubic-bezier(0.4, 0, 0.2, 1)",
    "will-change": "auto",
    "opacity": "1",
    "box-shadow": "none",
    "outline": "3px none oklab(0.195447 -0.00114017 -0.0608096 / 0.5)"
  }
} as const
