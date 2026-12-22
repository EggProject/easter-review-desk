// Measurements from the live prototype for the #533 navigation checks.

export const queue = {
  "layout": {
    "scrollHeight": 1389,
    "clientHeight": 656,
    "scrollTop": 0,
    "thumb": {
      "x": 728.859375,
      "y": 193,
      "width": 7,
      "height": 308.859375
    }
  },
  "reference": {
    "sidebar": {
      "headerLines": [
        "Review Desk",
        "4 session küld tételt"
      ],
      "entries": [
        {
          "label": "Várakozók",
          "count": "12"
        },
        {
          "label": "Döntések",
          "count": null
        },
        {
          "label": "Beküldések",
          "count": "2"
        },
        {
          "label": "SHOP-101",
          "count": "3"
        },
        {
          "label": "SHOP-102",
          "count": "5"
        },
        {
          "label": "SHOP-103",
          "count": "2"
        },
        {
          "label": "SHOP-104",
          "count": "1"
        },
        {
          "label": "SHOP-105",
          "count": "1"
        }
      ]
    },
    "headings": [
      "SHOP-104 (1)",
      "SHOP-102 (5)",
      "SHOP-103 (2)",
      "SHOP-101 (3)",
      "SHOP-105 (1)"
    ],
    "options": [
      {
        "label": "Maradhat így",
        "description": "A jelenlegi kosárelrendezés marad érvényben.",
        "recommended": false
      },
      {
        "label": "Kövessük a referenciát",
        "description": "Az ajándéksort és az oldalsó összesítőt is átvesszük.",
        "recommended": false
      }
    ],
    "comment": {
      "text": "Nézd meg az ajándékot és az összesítő helyét a két kosárban.",
      "waiting": "3 órája"
    }
  }
} as const

export const search = {
  "states": [
    {
      "box": {
        "x": 528,
        "y": 299.984375,
        "width": 384,
        "height": 332
      },
      "groups": [
        {
          "heading": "Rád vár",
          "items": [
            "Admin oldalak: 13 oldal két szélességben",
            "Kosár oldal: a referencia és a miénk",
            "Hangfelvétel kártya: hogyan jelezze, hogy lejátszható",
            "Pénztár 1. lépés: terv és megvalósítás",
            "Profil oldal: betöltés közbeni ugrás",
            "Termékkártya: az ár helye",
            "Kosár oldal: régi és új",
            "Szállítási díj szövege a pénztárban",
            "Kosár oldal: hol legyen az összesítő",
            "Lapozó nyíl a termék-körhintán",
            "Kosár oldal: kattintható prototípus",
            "Kategória menü mobilon"
          ]
        },
        {
          "heading": "Ugrás",
          "items": [
            "Várakozók",
            "Döntések",
            "Beküldések"
          ]
        }
      ],
      "empty": [],
      "value": ""
    },
    {
      "box": {
        "x": 528,
        "y": 299.984375,
        "width": 384,
        "height": 112
      },
      "groups": [],
      "empty": [
        "Nincs találat."
      ],
      "value": "qqqq"
    },
    {
      "box": {
        "x": 528,
        "y": 299.984375,
        "width": 384,
        "height": 180
      },
      "groups": [
        {
          "heading": "Tételek",
          "items": [
            "Lapozó nyíl a termék-körhintán"
          ]
        },
        {
          "heading": "Döntések",
          "items": [
            "D-0008 Egyik sem Lapozó nyíl a termék-körhintán"
          ]
        }
      ],
      "empty": [],
      "value": "nyíl"
    }
  ],
  "moves": [
    "Lapozó nyíl a termék-körhintán",
    "D-0008 Egyik sem Lapozó nyíl a termék-körhintán",
    "D-0008 Egyik sem Lapozó nyíl a termék-körhintán",
    "Lapozó nyíl a termék-körhintán",
    "D-0008 Egyik sem Lapozó nyíl a termék-körhintán",
    "Lapozó nyíl a termék-körhintán"
  ],
  "review": "Lapozó nyíl a termék-körhintán"
} as const

export const focus = {
  "panel tab": [
    {
      "focused": "Döntés",
      "selected": "Döntés"
    },
    {
      "key": "ArrowRight",
      "title": "Termékkártya: az ár helye",
      "focused": "Megjegyzések (2)",
      "selected": "Döntés"
    },
    {
      "key": "Enter",
      "title": "Termékkártya: az ár helye",
      "focused": "Megjegyzések (2)",
      "selected": "Megjegyzések (2)"
    },
    {
      "key": "ArrowRight",
      "title": "Termékkártya: az ár helye",
      "focused": "Körök (2)",
      "selected": "Megjegyzések (2)"
    },
    {
      "key": "Space",
      "title": "Termékkártya: az ár helye",
      "focused": "Körök (2)",
      "selected": "Körök (2)"
    },
    {
      "key": "ArrowLeft",
      "title": "Termékkártya: az ár helye",
      "focused": "Megjegyzések (2)",
      "selected": "Körök (2)"
    },
    {
      "key": "ArrowLeft",
      "title": "Termékkártya: az ár helye",
      "focused": "Döntés",
      "selected": "Körök (2)"
    }
  ],
  "decision radio": [
    {
      "focused": "",
      "checked": [
        "false",
        "false"
      ]
    },
    {
      "key": "ArrowDown",
      "title": "Termékkártya: az ár helye",
      "focused": "",
      "checked": [
        "false",
        "true"
      ]
    },
    {
      "key": "Enter",
      "title": "Termékkártya: az ár helye",
      "focused": "",
      "checked": [
        "false",
        "true"
      ]
    },
    {
      "key": "ArrowUp",
      "title": "Termékkártya: az ár helye",
      "focused": "",
      "checked": [
        "true",
        "false"
      ]
    },
    {
      "key": "Space",
      "title": "Termékkártya: az ár helye",
      "focused": "",
      "checked": [
        "true",
        "false"
      ]
    }
  ],
  "escape": ""
} as const

export const decisionRows = [
  {
    "id": "D-0008",
    "outcome": "Elutasítva\nEgyik sem",
    "title": "Lapozó nyíl a termék-körhintán",
    "issue": "SHOP-101",
    "session": "munkás 27",
    "when": "3 órája",
    "note": "A sor alatti nyíl magasságot foglal, ez így nem jó."
  },
  {
    "id": "D-0007",
    "outcome": "Elutasítva\nEgyik sem",
    "title": "Termékkártya: az ár helye",
    "issue": "SHOP-101",
    "session": "munkás 27",
    "when": "5 órája",
    "note": "Az ár rossz helyen van, nem csak a mérete a gond."
  },
  {
    "id": "D-0006",
    "outcome": "Elfogadva változtatással\nRendben van így",
    "title": "Terméklista: helyőrző betöltés közben",
    "issue": "SHOP-103",
    "session": "munkás 30",
    "when": "6 órája",
    "note": "A helyőrző kövesse a kártyák alakját, ne három kocka legyen."
  },
  {
    "id": "D-0005",
    "outcome": "Elfogadva\nMegfelel a tervnek",
    "title": "Pénztár 3. lépés: szállítási módok",
    "issue": "SHOP-102",
    "session": "munkás 22",
    "when": "1 napja",
    "note": ""
  },
  {
    "id": "D-0004",
    "outcome": "Elfogadva\nKártyák felül, diagram alul",
    "title": "Admin vezérlőpult: diagramok elrendezése",
    "issue": "SHOP-104",
    "session": "munkás 22",
    "when": "1 napja",
    "note": ""
  },
  {
    "id": "D-0003",
    "outcome": "Elutasítva\nEgyik sem",
    "title": "Termékkártya: az ár mérete",
    "issue": "SHOP-101",
    "session": "munkás 27",
    "when": "2 napja",
    "note": "Nem a méret a gond, hanem a hely."
  },
  {
    "id": "D-0002",
    "outcome": "Elutasítva\nEgyik sem",
    "title": "Pénztár 3. lépés: szállítási módok",
    "issue": "SHOP-102",
    "session": "munkás 22",
    "when": "2 napja",
    "note": "Hiányzik a szállítási díj a módok mellől."
  },
  {
    "id": "D-0001",
    "outcome": "Elutasítva\nEgyik sem",
    "title": "Admin vezérlőpult: diagramok elrendezése",
    "issue": "SHOP-104",
    "session": "munkás 22",
    "when": "2 napja",
    "note": "A diagramok túl kicsik, nem olvashatók."
  }
] as const

export const scenes = {
  "varakozok-sotet.png": {
    "counts": [
      "3",
      "5",
      "2",
      "1",
      "1"
    ],
    "ids": [
      "s-w22",
      "s-coord",
      "s-w22",
      "s-coord",
      "s-w22",
      "s-w27",
      "s-w30",
      "s-w30",
      "s-w27",
      "s-w27",
      "s-w27",
      "s-coord",
      "s-w22"
    ],
    "artwork": [
      {
        "width": 390,
        "height": 470,
        "sha256": "06daf354f81251420b418bd3395cd5fe762b1121384cc040d8a62dacbe747332"
      },
      {
        "width": 1440,
        "height": 560,
        "sha256": "73f21c56bef92536b5ee06c278a1115dca74dabb57c0ae58595b9d397d02a23a"
      },
      {
        "width": 1440,
        "height": 392,
        "sha256": "637bb04de1aa06f34974591d2db0d002a46a6d72801749ea9489355502b08647"
      },
      {
        "width": 1440,
        "height": 486,
        "sha256": "a6c5da709df02ee71cf2c6d1e4050b7227c6e6e24a5a0d426f93d6b1d08e95c9"
      },
      {
        "width": 1440,
        "height": 593,
        "sha256": "3c973d3980dc365d1c690fad21d17ac4442190ce6c057c9985e1921c94b46b67"
      },
      {
        "width": 1440,
        "height": 515,
        "sha256": "066527c79d8e07e07396d716ff58e6dfbe515d03cf8039d453891e47a170ca9d"
      },
      {
        "width": 390,
        "height": 380,
        "sha256": "884ff5794535ba36883cfbeab86a2e90c492638898f3ef78a60ad2dc539411e8"
      },
      {
        "width": 390,
        "height": 380,
        "sha256": "ccd30758e1a2cccc803472aa70dfb6c75c3932501ff2da4de596f7814ff63096"
      },
      {
        "width": 1440,
        "height": 640,
        "sha256": "788986ef36f0552fad3eeed1b9ab3ab9d10070e5997a34dffe746374681b5893"
      },
      {
        "width": 1440,
        "height": 640,
        "sha256": "39d16984dc9a4a8bfee76464dab81fd855695286d26249ef82e3c3ae6188f02e"
      },
      {
        "width": 1280,
        "height": 430,
        "sha256": "cd4ea6c9b8c611bf298e5be7e93f209ff737890f9405a0be9bf61e19c390c88c"
      },
      {
        "width": 1280,
        "height": 430,
        "sha256": "32e352b603929778057d2aceeaec42092fb56b606c1c6e4502e18f69b1e67440"
      },
      {
        "width": 390,
        "height": 568,
        "sha256": "049c8e5c0aaca990a4a6831fcb0a59a1656b36d15c1845d38a147a7ff7c0345f"
      },
      {
        "width": 390,
        "height": 470,
        "sha256": "06daf354f81251420b418bd3395cd5fe762b1121384cc040d8a62dacbe747332"
      },
      {
        "width": 1440,
        "height": 560,
        "sha256": "73f21c56bef92536b5ee06c278a1115dca74dabb57c0ae58595b9d397d02a23a"
      },
      {
        "width": 390,
        "height": 470,
        "sha256": "3207ccb191b21c4e8d7b4ea0cbccc541b5386b76a32df271b2c0dda02d3c9856"
      },
      {
        "width": 1440,
        "height": 560,
        "sha256": "96b04789dbf7a4a112fe75c4500bf5f5d7823d658319f5c96253b0e94f7ae076"
      }
    ]
  },
  "kereso.png": {
    "counts": [
      "3",
      "5",
      "2",
      "1",
      "1"
    ],
    "ids": [
      "s-w22",
      "s-coord",
      "s-w22",
      "s-coord",
      "s-w22",
      "s-w27",
      "s-w30",
      "s-w30",
      "s-w27",
      "s-w27",
      "s-w27",
      "s-coord",
      "s-coord"
    ],
    "artwork": [
      {
        "width": 390,
        "height": 470,
        "sha256": "06daf354f81251420b418bd3395cd5fe762b1121384cc040d8a62dacbe747332"
      },
      {
        "width": 1440,
        "height": 560,
        "sha256": "73f21c56bef92536b5ee06c278a1115dca74dabb57c0ae58595b9d397d02a23a"
      },
      {
        "width": 1440,
        "height": 392,
        "sha256": "637bb04de1aa06f34974591d2db0d002a46a6d72801749ea9489355502b08647"
      },
      {
        "width": 1440,
        "height": 486,
        "sha256": "a6c5da709df02ee71cf2c6d1e4050b7227c6e6e24a5a0d426f93d6b1d08e95c9"
      },
      {
        "width": 1440,
        "height": 593,
        "sha256": "3c973d3980dc365d1c690fad21d17ac4442190ce6c057c9985e1921c94b46b67"
      },
      {
        "width": 1440,
        "height": 515,
        "sha256": "066527c79d8e07e07396d716ff58e6dfbe515d03cf8039d453891e47a170ca9d"
      },
      {
        "width": 390,
        "height": 380,
        "sha256": "884ff5794535ba36883cfbeab86a2e90c492638898f3ef78a60ad2dc539411e8"
      },
      {
        "width": 390,
        "height": 380,
        "sha256": "ccd30758e1a2cccc803472aa70dfb6c75c3932501ff2da4de596f7814ff63096"
      },
      {
        "width": 1440,
        "height": 640,
        "sha256": "788986ef36f0552fad3eeed1b9ab3ab9d10070e5997a34dffe746374681b5893"
      },
      {
        "width": 1440,
        "height": 640,
        "sha256": "39d16984dc9a4a8bfee76464dab81fd855695286d26249ef82e3c3ae6188f02e"
      },
      {
        "width": 1280,
        "height": 430,
        "sha256": "cd4ea6c9b8c611bf298e5be7e93f209ff737890f9405a0be9bf61e19c390c88c"
      },
      {
        "width": 1280,
        "height": 430,
        "sha256": "32e352b603929778057d2aceeaec42092fb56b606c1c6e4502e18f69b1e67440"
      },
      {
        "width": 390,
        "height": 568,
        "sha256": "049c8e5c0aaca990a4a6831fcb0a59a1656b36d15c1845d38a147a7ff7c0345f"
      },
      {
        "width": 1440,
        "height": 392,
        "sha256": "637bb04de1aa06f34974591d2db0d002a46a6d72801749ea9489355502b08647"
      },
      {
        "width": 1440,
        "height": 486,
        "sha256": "a6c5da709df02ee71cf2c6d1e4050b7227c6e6e24a5a0d426f93d6b1d08e95c9"
      }
    ]
  },
  "dontesek.png": {
    "counts": [
      "3",
      "5",
      "2",
      "1",
      "1"
    ],
    "ids": [
      "s-w27",
      "s-w27",
      "s-w30",
      "s-w22",
      "s-w22",
      "s-w27",
      "s-w22",
      "s-w22"
    ],
    "artwork": []
  },
  "dontes-reszlet.png": {
    "counts": [
      "3",
      "5",
      "2",
      "1",
      "1"
    ],
    "ids": [
      "s-w27",
      "s-w27",
      "s-w30",
      "s-w22",
      "s-w22",
      "s-w27",
      "s-w22",
      "s-w22"
    ],
    "artwork": [
      {
        "width": 1280,
        "height": 430,
        "sha256": "cd4ea6c9b8c611bf298e5be7e93f209ff737890f9405a0be9bf61e19c390c88c"
      }
    ]
  }
} as const
