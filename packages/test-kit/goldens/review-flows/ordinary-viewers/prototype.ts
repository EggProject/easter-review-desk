// Measurements from the live prototype for the #533 viewer checks.

// The two picture columns of r-price at 390 px.
export const priceColumns = [378.21875,378.21875] as const

// The scrollbar of keppar.png.
export const kepparScrollbar = {
  "scrollHeight": 1531,
  "clientHeight": 760,
  "scrollTop": 0,
  "overflowY": "scroll",
  "flagged": true,
  "track": {
    "x": 1050.4375,
    "y": 140,
    "width": 10,
    "height": 760
  },
  "thumb": {
    "x": 1052.4375,
    "y": 141,
    "width": 7,
    "height": 376.265625
  }
} as const

// The scrollbar of each image mode scene.
export const modeScrollbars = {
  "keppar-huzo.png": {
    "scrollHeight": 1592,
    "clientHeight": 760,
    "scrollTop": 0,
    "track": {
      "x": 1050.4375,
      "y": 140,
      "width": 10,
      "height": 760
    },
    "thumb": {
      "x": 1052.4375,
      "y": 141,
      "width": 7,
      "height": 361.84375
    }
  },
  "keppar-kulonbseg.png": {
    "scrollHeight": 1628,
    "clientHeight": 760,
    "scrollTop": 0,
    "track": {
      "x": 1050.4375,
      "y": 140,
      "width": 10,
      "height": 760
    },
    "thumb": {
      "x": 1052.4375,
      "y": 141,
      "width": 7,
      "height": 353.84375
    }
  },
  "figyelmeztetes.png": {
    "scrollHeight": 878,
    "clientHeight": 760,
    "scrollTop": 0,
    "track": {
      "x": 1050.4375,
      "y": 140,
      "width": 10,
      "height": 760
    },
    "thumb": {
      "x": 1052.4375,
      "y": 141,
      "width": 7,
      "height": 656.125
    }
  },
  "keppar-mobil.png": {
    "scrollHeight": 1777,
    "clientHeight": 844,
    "scrollTop": 0,
    "track": {
      "x": 380,
      "y": 0,
      "width": 10,
      "height": 844
    },
    "thumb": {
      "x": 382,
      "y": 1,
      "width": 7,
      "height": 399.90625
    }
  },
  "jeloles-szin.png": {
    "scrollHeight": 1737,
    "clientHeight": 760,
    "scrollTop": 589,
    "track": {
      "x": 1050.4375,
      "y": 140,
      "width": 10,
      "height": 760
    },
    "thumb": {
      "x": 1052.4375,
      "y": 398.030517578125,
      "width": 7,
      "height": 331.640625
    }
  }
} as const

// The modes and sizes the four image kinds offer.
export const modeObservations = [
  {
    "views": [
      "Egymás mellett",
      "Egymás alatt",
      "Húzó",
      "Áttűnés",
      "Különbség"
    ],
    "sizes": [
      "Illesztés",
      "100%",
      "200%"
    ],
    "size": {
      "Illesztés": [
        {
          "x": 272,
          "y": 340,
          "width": 378.21875,
          "height": 1124.953125
        },
        {
          "x": 666.21875,
          "y": 340,
          "width": 378.21875,
          "height": 1124.953125
        }
      ],
      "100%": [
        {
          "x": 272,
          "y": 340,
          "width": 390,
          "height": 1160
        },
        {
          "x": 678,
          "y": 340,
          "width": 390,
          "height": 1160
        }
      ],
      "200%": [
        {
          "x": 272,
          "y": 340,
          "width": 780,
          "height": 2320
        },
        {
          "x": 1068,
          "y": 340,
          "width": 780,
          "height": 2320
        }
      ]
    },
    "view": {
      "Egymás mellett": {
        "pressed": [
          "Egymás mellett"
        ],
        "boxes": [
          {
            "x": 272,
            "y": 340,
            "width": 378.21875,
            "height": 1124.953125
          },
          {
            "x": 666.21875,
            "y": 340,
            "width": 378.21875,
            "height": 1124.953125
          }
        ],
        "sliders": [],
        "difference": false
      },
      "Egymás alatt": {
        "pressed": [
          "Egymás alatt"
        ],
        "boxes": [
          {
            "x": 272,
            "y": 340,
            "width": 390,
            "height": 1160
          },
          {
            "x": 272,
            "y": 1540,
            "width": 390,
            "height": 1160
          }
        ],
        "sliders": [],
        "difference": false
      },
      "Húzó": {
        "pressed": [
          "Húzó"
        ],
        "boxes": [
          {
            "x": 272,
            "y": 366,
            "width": 390,
            "height": 1160
          },
          {
            "x": 272,
            "y": 366,
            "width": 390,
            "height": 1160
          }
        ],
        "sliders": [
          "Előtte és Utána összehasonlítása"
        ],
        "difference": false
      },
      "Áttűnés": {
        "pressed": [
          "Áttűnés"
        ],
        "boxes": [
          {
            "x": 272,
            "y": 402,
            "width": 390,
            "height": 1160
          },
          {
            "x": 272,
            "y": 402,
            "width": 390,
            "height": 1160
          }
        ],
        "sliders": [
          "Áttűnés mértéke"
        ],
        "difference": false
      },
      "Különbség": {
        "pressed": [
          "Különbség"
        ],
        "boxes": [
          {
            "x": 272,
            "y": 402,
            "width": 390,
            "height": 1160
          },
          {
            "x": 272,
            "y": 402,
            "width": 390,
            "height": 1160
          }
        ],
        "sliders": [],
        "difference": true
      }
    }
  },
  {
    "views": [
      "Egymás mellett",
      "Egymás alatt",
      "Húzó",
      "Áttűnés",
      "Különbség"
    ],
    "sizes": [
      "Illesztés",
      "100%",
      "200%"
    ],
    "size": {
      "Illesztés": [
        {
          "x": 272,
          "y": 296,
          "width": 378.21875,
          "height": 155.75
        },
        {
          "x": 666.21875,
          "y": 296,
          "width": 378.21875,
          "height": 135.265625
        }
      ],
      "100%": [
        {
          "x": 272,
          "y": 296,
          "width": 1440,
          "height": 593
        },
        {
          "x": 1728,
          "y": 296,
          "width": 1440,
          "height": 515
        }
      ],
      "200%": [
        {
          "x": 272,
          "y": 296,
          "width": 2880,
          "height": 1186
        },
        {
          "x": 3168,
          "y": 296,
          "width": 2880,
          "height": 1030
        }
      ]
    },
    "view": {
      "Egymás mellett": {
        "pressed": [
          "Egymás mellett"
        ],
        "boxes": [
          {
            "x": 272,
            "y": 296,
            "width": 378.21875,
            "height": 155.75
          },
          {
            "x": 666.21875,
            "y": 296,
            "width": 378.21875,
            "height": 135.265625
          }
        ],
        "sliders": [],
        "difference": false
      },
      "Egymás alatt": {
        "pressed": [
          "Egymás alatt"
        ],
        "boxes": [
          {
            "x": 272,
            "y": 296,
            "width": 772.4375,
            "height": 318.09375
          },
          {
            "x": 272,
            "y": 654.09375,
            "width": 772.4375,
            "height": 276.25
          }
        ],
        "sliders": [],
        "difference": false
      },
      "Húzó": {
        "pressed": [
          "Húzó"
        ],
        "boxes": [
          {
            "x": 272,
            "y": 322,
            "width": 772.4375,
            "height": 318.09375
          },
          {
            "x": 272,
            "y": 322,
            "width": 772.4375,
            "height": 276.25
          }
        ],
        "sliders": [
          "Terv és Megvalósítás összehasonlítása"
        ],
        "difference": false
      },
      "Áttűnés": {
        "pressed": [
          "Áttűnés"
        ],
        "boxes": [
          {
            "x": 272,
            "y": 358,
            "width": 772.4375,
            "height": 318.09375
          },
          {
            "x": 272,
            "y": 358,
            "width": 772.4375,
            "height": 276.25
          }
        ],
        "sliders": [
          "Áttűnés mértéke"
        ],
        "difference": false
      },
      "Különbség": {
        "pressed": [
          "Különbség"
        ],
        "boxes": [
          {
            "x": 272,
            "y": 382,
            "width": 772.4375,
            "height": 318.09375
          },
          {
            "x": 272,
            "y": 382,
            "width": 772.4375,
            "height": 276.25
          }
        ],
        "sliders": [],
        "difference": true
      }
    }
  },
  {
    "views": [
      "Egymás mellett",
      "Egymás alatt",
      "Húzó",
      "Áttűnés",
      "Különbség"
    ],
    "sizes": [
      "Illesztés",
      "100%",
      "200%"
    ],
    "size": {
      "Illesztés": [
        {
          "x": 272,
          "y": 296,
          "width": 378.21875,
          "height": 102.953125
        },
        {
          "x": 666.21875,
          "y": 296,
          "width": 378.21875,
          "height": 127.640625
        }
      ],
      "100%": [
        {
          "x": 272,
          "y": 296,
          "width": 1440,
          "height": 392
        },
        {
          "x": 1728,
          "y": 296,
          "width": 1440,
          "height": 486
        }
      ],
      "200%": [
        {
          "x": 272,
          "y": 296,
          "width": 2880,
          "height": 784
        },
        {
          "x": 3168,
          "y": 296,
          "width": 2880,
          "height": 972
        }
      ]
    },
    "view": {
      "Egymás mellett": {
        "pressed": [
          "Egymás mellett"
        ],
        "boxes": [
          {
            "x": 272,
            "y": 296,
            "width": 378.21875,
            "height": 102.953125
          },
          {
            "x": 666.21875,
            "y": 296,
            "width": 378.21875,
            "height": 127.640625
          }
        ],
        "sliders": [],
        "difference": false
      },
      "Egymás alatt": {
        "pressed": [
          "Egymás alatt"
        ],
        "boxes": [
          {
            "x": 272,
            "y": 296,
            "width": 772.4375,
            "height": 210.265625
          },
          {
            "x": 272,
            "y": 546.265625,
            "width": 772.4375,
            "height": 260.6875
          }
        ],
        "sliders": [],
        "difference": false
      },
      "Húzó": {
        "pressed": [
          "Húzó"
        ],
        "boxes": [
          {
            "x": 272,
            "y": 322,
            "width": 772.4375,
            "height": 210.265625
          },
          {
            "x": 272,
            "y": 322,
            "width": 772.4375,
            "height": 260.6875
          }
        ],
        "sliders": [
          "Referencia és A miénk összehasonlítása"
        ],
        "difference": false
      },
      "Áttűnés": {
        "pressed": [
          "Áttűnés"
        ],
        "boxes": [
          {
            "x": 272,
            "y": 358,
            "width": 772.4375,
            "height": 210.265625
          },
          {
            "x": 272,
            "y": 358,
            "width": 772.4375,
            "height": 260.6875
          }
        ],
        "sliders": [
          "Áttűnés mértéke"
        ],
        "difference": false
      },
      "Különbség": {
        "pressed": [
          "Különbség"
        ],
        "boxes": [
          {
            "x": 272,
            "y": 382,
            "width": 772.4375,
            "height": 210.265625
          },
          {
            "x": 272,
            "y": 382,
            "width": 772.4375,
            "height": 260.6875
          }
        ],
        "sliders": [],
        "difference": true
      }
    }
  },
  {
    "views": null,
    "sizes": [
      "Illesztés",
      "100%",
      "200%"
    ],
    "size": {
      "Illesztés": [
        {
          "x": 272,
          "y": 244,
          "width": 390,
          "height": 568
        }
      ],
      "100%": [
        {
          "x": 272,
          "y": 244,
          "width": 390,
          "height": 568
        }
      ],
      "200%": [
        {
          "x": 272,
          "y": 244,
          "width": 780,
          "height": 1136
        }
      ]
    },
    "view": {}
  }
] as const
