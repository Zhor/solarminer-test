"use strict";
// SM.szenarien — Demo-Standort, reproduzierbare Beispielstunden und Startzustände (Paket SM-1).
// DOM-frei, UMD (docs/schnittstellen.md Abschnitt 1 und 3). Alle Werte intern ganzzahlig:
// Energie in Wh, Geld in Hundertstel-Cent (hc, 0,0001 €, Vertrag §7g), Strompreise in m€ je kWh.
(function (root, fabrik) {
  const mod = fabrik(root);
  if (typeof module === "object" && module.exports) module.exports = mod;
  else { root.SM = root.SM || {}; root.SM.szenarien = mod; }
})(typeof self !== "undefined" ? self : this, function () {
  const standort = {
    id: "demo-sonnenfeld",
    name: "Demo-Standort Sonnenfeld",
    art: "demo",
    flaechen: [{ id: "sued", name: "Solarfläche Süd", preisJeKWpHc: 5000000 }],
    minerModelle: [{ id: "m1", name: "Miner M1", preisJeTHsHc: 1000000, whJeTHsUndStunde: 15 }],
    akku: { preisJeKWhHc: 3000000 },
  };

  // Demo-Stundensatz in Tausendstel-Sats je voll versorgtem TH/s (AC-07): 46,85 Sats je TH/s und
  // Tag (Hashprice Nov. 2026) / 24 = 1,952 Sats je Stunde. Gilt für jede Beispielstunde.
  const MSATS_JE_THS = 1952;

  function stunde(id, beginn, ende, solarSued, fremdOrders, naechste, prognoseSued) {
    return {
      id, beginn, ende,
      solarWhJeKWp: { sued: solarSued },
      msatsJeTHs: MSATS_JE_THS,
      fremdOrders,
      naechste,
      // Prognose dieser Stunde, solange sie die kommende ist (Vorschau).
      prognose: { solarWhJeKWp: { sued: prognoseSued }, msatsJeTHs: MSATS_JE_THS },
    };
  }
  function kauf(id, preisMilliJeKWh, mengeWh, zeit) { return { id, seite: "kauf", preisMilliJeKWh, mengeWh, zeit }; }
  function verkauf(id, preisMilliJeKWh, mengeWh, zeit) { return { id, seite: "verkauf", preisMilliJeKWh, mengeWh, zeit }; }

  const stunden = {};
  [
    // Freier Modus und geführte Tour (Vertrag §7c): ein Beispieltag von 9 bis 13 Uhr, danach von vorn.
    // Mit dem Tour-Vorschlag (2 kWp, 1 kWh, 1 TH/s, Miner an) ergibt sich, von Hand nachgerechnet:
    // f-h1: 2 × 350 = 700 Wh gehen in den Akku (Miner läuft erst ab f-h2).
    // f-h2: 2 × 550 = 1100 Wh, Miner 15 Wh, Akku nimmt 300 Wh, 785 Wh Überschuss. Höchstes Gebot
    //       200 m€/kWh: beim voreingestellten Mindestpreis 250 kein Verkauf (Schritt 5), bei 200 Verkauf.
    // f-h3: das Angebot f3-a2 (120 m€/kWh × 200 Wh) füllt eine Kauforder 150 m€/kWh × 300 Wh aus
    //       Schritt 6 zu 200 Wh; 100 Wh bleiben offen (Schritt 8).
    stunde("f-h1", "09:00", "10:00", 350,
      [kauf("f1-g1", 180, 2000, "09:10"), verkauf("f1-a1", 240, 2000, "09:20")], "f-h2", 330),
    stunde("f-h2", "10:00", "11:00", 550,
      [kauf("f2-g1", 200, 2000, "10:05"), verkauf("f2-a1", 230, 1500, "10:30")], "f-h3", 600),
    stunde("f-h3", "11:00", "12:00", 700,
      [verkauf("f3-a2", 120, 200, "11:05"), kauf("f3-g1", 210, 3000, "11:15"), kauf("f3-g2", 170, 2000, "11:40"),
        verkauf("f3-a1", 250, 1000, "11:25")], "f-h4", 650),
    stunde("f-h4", "12:00", "13:00", 800,
      [kauf("f4-g1", 220, 3000, "12:05"), verkauf("f4-a1", 260, 2000, "12:35")], "f-h1", 820),
  ].forEach(function (s) { stunden[s.id] = s; });

  function zustand(teil) {
    const basis = {
      version: 1,
      standort: "demo",
      stunde: "f-h1",
      guthabenHc: 20000000,
      reserviertGuthabenHc: 0,
      anteile: { flaechen: { sued: 0 }, akkuKWh: 0, miner: { m1: 0 } },
      akku: { inhaltWh: 0, reserviertEnergieWh: 0, reserviertPlatzWh: 0 },
      miner: { m1: { an: false, geplantAn: false } },
      orders: [],
      automatik: {
        verkauf: { aktiv: true, mindestpreisMilliJeKWh: 0, akkuSchwelleProzent: 100, inklGebuehr: false },
        zukauf: { aktiv: false, hoechstpreisMilliJeKWh: 0, inklGebuehr: false },
      },
      msatsGesamt: 0,
      historie: [],
    };
    return Object.assign(basis, teil);
  }

  const start = {
    // 2.000 € Demoguthaben, leeres Portfolio (G-001 v002): je ein Anteil jedes Typs lässt 1.100 € übrig.
    // Mindestpreis 0,250 €/kWh voreingestellt: Überschuss wird erst ab diesem Gebot verkauft (Tour Schritt 5).
    frei: zustand({
      automatik: {
        verkauf: { aktiv: true, mindestpreisMilliJeKWh: 250, akkuSchwelleProzent: 100, inklGebuehr: false },
        zukauf: { aktiv: false, hoechstpreisMilliJeKWh: 0, inklGebuehr: false },
      },
    }),
  };

  // Gekennzeichneter Demo-Kurs (Stand 03.12.2026) für den Miner-Ertrag in €/kWh (AC-27).
  const demoKursEuroJeBTC = 50000;

  return { standort, stunden, start, demoKursEuroJeBTC };
});
