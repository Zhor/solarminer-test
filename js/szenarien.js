"use strict";
// SM.szenarien — Demo-Standort, reproduzierbare Beispielstunden und Startzustände (Paket SM-1).
// DOM-frei, UMD (docs/schnittstellen.md Abschnitt 1 und 3). Alle Werte intern ganzzahlig:
// Energie in Wh, Geld in Milli-Euro (m€), Strompreise in m€ je kWh.
(function (root, fabrik) {
  const mod = fabrik(root);
  if (typeof module === "object" && module.exports) module.exports = mod;
  else { root.SM = root.SM || {}; root.SM.szenarien = mod; }
})(typeof self !== "undefined" ? self : this, function () {
  const standort = {
    id: "demo-sonnenfeld",
    name: "Demo-Standort Sonnenfeld",
    art: "demo",
    flaechen: [{ id: "sued", name: "Solarfläche Süd", preisJeKWpMilli: 500000 }],
    minerModelle: [{ id: "m1", name: "Miner M1", preisJeTHsMilli: 100000, whJeTHsUndStunde: 15 }],
    akku: { preisJeKWhMilli: 300000 },
  };

  function stunde(id, beginn, ende, solarSued, satsJeTHs, fremdOrders, naechste, prognoseSued) {
    return {
      id, beginn, ende,
      solarWhJeKWp: { sued: solarSued },
      satsJeTHs,
      fremdOrders,
      naechste,
      // Prognose dieser Stunde, solange sie die kommende ist (Vorschau).
      prognose: { solarWhJeKWp: { sued: prognoseSued }, satsJeTHs },
    };
  }
  function kauf(id, preisMilliJeKWh, mengeWh, zeit) { return { id, seite: "kauf", preisMilliJeKWh, mengeWh, zeit }; }
  function verkauf(id, preisMilliJeKWh, mengeWh, zeit) { return { id, seite: "verkauf", preisMilliJeKWh, mengeWh, zeit }; }

  const stunden = {};
  [
    // Freier Modus: ein Beispieltag von 9 bis 13 Uhr, danach beginnt er von vorn.
    stunde("f-h1", "09:00", "10:00", 350, 37,
      [kauf("f1-g1", 180, 2000, "09:10"), verkauf("f1-a1", 240, 2000, "09:20")], "f-h2", 330),
    stunde("f-h2", "10:00", "11:00", 550, 37,
      [kauf("f2-g1", 200, 2000, "10:05"), verkauf("f2-a1", 230, 1500, "10:30")], "f-h3", 600),
    stunde("f-h3", "11:00", "12:00", 700, 38,
      [kauf("f3-g1", 210, 3000, "11:15"), kauf("f3-g2", 170, 2000, "11:40"),
        verkauf("f3-a1", 250, 1000, "11:25")], "f-h4", 650),
    stunde("f-h4", "12:00", "13:00", 800, 36,
      [kauf("f4-g1", 220, 3000, "12:05"), verkauf("f4-a1", 260, 2000, "12:35")], "f-h1", 820),

    // Kapitel 1: Abendstunden. Der Miner läuft ab der Stunde nach dem Einschalten. Dann liefert
    // 1 kWp 120 Wh (Miner 1 TH/s braucht 15 Wh, voll gedeckt), danach 9 Wh (60 % ohne Akku).
    stunde("t1-h1", "17:00", "18:00", 200, 37, [], "t1-h2", 190),
    stunde("t1-h2", "18:00", "19:00", 120, 37, [], "t1-h3", 110),
    stunde("t1-h3", "19:00", "20:00", 9, 37, [], null, 10),

    // Kapitel 2: 5 kWp × 800 Wh = 4000 Wh Überschuss bei vollem Akku. Höchstes Gebot 220 m€/kWh
    // für 3000 Wh, das nächste 180 m€/kWh. Mindestpreis 250 → kein Verkauf, 200 → 3000 Wh verkauft.
    stunde("t2-h1", "12:00", "13:00", 800, 37,
      [kauf("k2-g1", 220, 3000, "12:05"), verkauf("k2-a1", 260, 1000, "12:15"),
        kauf("k2-g2", 180, 2000, "12:20")], "t2-h2", 780),
    stunde("t2-h2", "13:00", "14:00", 700, 37,
      [kauf("k2-g3", 230, 2000, "13:10"), kauf("k2-g4", 190, 2000, "13:30")], null, 720),

    // Kapitel 3: früh morgens billig einkaufen (Angebot 90 m€/kWh), eine Stunde später an
    // Gebote von 300 und 260 m€/kWh verkaufen.
    stunde("t3-h1", "05:00", "06:00", 0, 37,
      [verkauf("k3-a1", 90, 3000, "05:10"), verkauf("k3-a2", 120, 2000, "05:25"),
        kauf("k3-g1", 70, 1000, "05:30")], "t3-h2", 0),
    stunde("t3-h2", "06:00", "07:00", 0, 37,
      [kauf("k3-g2", 300, 2000, "06:05"), kauf("k3-g3", 260, 2000, "06:20"),
        verkauf("k3-a3", 280, 1000, "06:40")], "t3-h3", 20),
    stunde("t3-h3", "07:00", "08:00", 60, 37,
      [kauf("k3-g4", 240, 1000, "07:15")], null, 60),
  ].forEach(function (s) { stunden[s.id] = s; });

  function zustand(teil) {
    const basis = {
      version: 1,
      standort: "demo",
      stunde: "f-h1",
      guthabenMilli: 1000000,
      reserviertGuthabenMilli: 0,
      anteile: { flaechen: { sued: 0 }, akkuKWh: 0, miner: { m1: 0 } },
      akku: { inhaltWh: 0, reserviertEnergieWh: 0, reserviertPlatzWh: 0 },
      miner: { m1: { an: false, geplantAn: false } },
      orders: [],
      automatik: {
        verkauf: { aktiv: true, mindestpreisMilliJeKWh: 0, akkuSchwelleProzent: 100, inklGebuehr: false },
        zukauf: { aktiv: false, hoechstpreisMilliJeKWh: 0, inklGebuehr: false },
      },
      satsGesamt: 0,
      historie: [],
      tutorial: { kapitel: null, abgeschlossen: [] },
    };
    return Object.assign(basis, teil);
  }

  const start = {
    // 1.000 € Demoguthaben, leeres Portfolio.
    frei: zustand({}),
    // Wie frei, aber in den Abendstunden von Kapitel 1.
    kapitel1: zustand({ stunde: "t1-h1", tutorial: { kapitel: 1, abgeschlossen: [] } }),
    // Fertiger Anlagenmix mit vollem 2-kWh-Akku; Miner aus, damit der ganze Ertrag Überschuss ist.
    kapitel2: zustand({
      stunde: "t2-h1",
      guthabenMilli: 100000,
      anteile: { flaechen: { sued: 5 }, akkuKWh: 2, miner: { m1: 1 } },
      akku: { inhaltWh: 2000, reserviertEnergieWh: 0, reserviertPlatzWh: 0 },
      automatik: {
        verkauf: { aktiv: true, mindestpreisMilliJeKWh: 250, akkuSchwelleProzent: 100, inklGebuehr: false },
        zukauf: { aktiv: false, hoechstpreisMilliJeKWh: 0, inklGebuehr: false },
      },
      tutorial: { kapitel: 2, abgeschlossen: [] },
    }),
    // Leerer 5-kWh-Akku und 100 € für eine Kauforder, keine Solarfläche.
    kapitel3: zustand({
      stunde: "t3-h1",
      guthabenMilli: 100000,
      anteile: { flaechen: { sued: 0 }, akkuKWh: 5, miner: { m1: 0 } },
      tutorial: { kapitel: 3, abgeschlossen: [] },
    }),
  };

  const tutorial = {
    kapitel1: {
      stunde: "t1-h1",
      titel: "Für mich selbst minen",
      hinweise: [
        "Kaufe einen Anteil Solarfläche und einen Anteil Miner mit deinem Demoguthaben.",
        "Schalte den Miner ein. Die Änderung wirkt ab der nächsten Stunde: die erste simulierte Stunde läuft noch ohne ihn.",
        "In der Stunde darauf ist der Miner an. Ist sein Bedarf voll gedeckt, bekommst du den ganzen Demo-Stundensatz an Demo-Sats.",
        "In der nächsten Stunde scheint kaum noch Sonne. Bei Teildeckung bekommst du nur den entsprechenden Anteil der Demo-Sats.",
      ],
    },
    kapitel2: {
      stunde: "t2-h1",
      titel: "Überschüssigen Strom verkaufen",
      hinweise: [
        "Dein Akku ist voll, der Miner ist aus: der ganze Solarertrag dieser Stunde ist Überschuss.",
        "Der automatische Verkauf bedient Kaufgebote im Orderbuch, die mindestens deinen Mindestpreis bieten.",
        "Simuliere die Stunde mit dem voreingestellten Mindestpreis und lies in der Abrechnung, warum nichts verkauft wurde.",
        "Simuliere dieselbe Stunde erneut und ändere nur den Mindestpreis. Als Taker zahlst du 1 % Gebühr am Demo-Markt.",
      ],
      mindestpreisOhneVerkauf: 250,
      mindestpreisMitVerkauf: 200,
    },
    kapitel3: {
      stunde: "t3-h1",
      titel: "Strom günstig einkaufen und teuer verkaufen",
      hinweise: [
        "Stelle eine Kauforder: sie reserviert Demoguthaben und freien Akkuplatz.",
        "Simuliere die Stunde. Verkaufsangebote zu deinem Preis oder darunter füllen deine Order zu deinem Preis, ohne Gebühr.",
        "Ist die Order nur teilweise ausgeführt, bleibt nur der Rest reserviert.",
        "Biete die gespeicherte Energie in der nächsten Stunde mit einer Verkaufsorder an. Sie ist dann für anderes gesperrt.",
      ],
      // Vorschlag für die Orders: Kauf in t3-h1 (trifft das Angebot 90 m€/kWh), Verkauf in t3-h2.
      kaufPreisMilliJeKWh: 100,
      kaufMengeWh: 4000,
      verkaufPreisMilliJeKWh: 250,
    },
  };

  return { standort, stunden, start, tutorial };
});
