"use strict";
// Paket SM-2 · Geführte Tour im freien Modus (Vertrag §7c, AC-14 … AC-16, AC-28). DOM-frei, UMD:
// die Schritte sind Daten, die App hebt hervor und zeigt den Hinweiskasten.
// Ein Schritt: { id, titel, text, ziel, bereich, erfuellt(zustand, ergebnis) }. `text` und `ziel` dürfen
// Funktionen des Stands sein, damit der Hinweis nur Werte nennt, die im aktuellen Stand stimmen (AC-28).
// `ergebnis` ist die Live-Abrechnung der laufenden Stunde (Vertrag §7b), oder null.
(function (root, fabrik) {
  const mod = fabrik(root);
  if (typeof module === "object" && module.exports) module.exports = mod;
  else { root.SM = root.SM || {}; root.SM.tutorial = mod; }
})(typeof self !== "undefined" ? self : this, function (root) {
  const imKnoten = typeof module === "object" && module.exports;
  const E = () => (imKnoten ? require("./engine.js") : root.SM.engine);
  const f = () => E().format;

  // Tour-Vorschlag; mit den f-Stunden in js/szenarien.js treten so Verkauf (Schritt 5) und
  // Ausführung der Kauforder (Schritt 8) ein.
  const vorschlag = { flaecheKWp: 2, akkuKWh: 1, minerTHs: 1, kaufPreisMilliJeKWh: 150, kaufMengeWh: 300 };

  const flaeche = (z) => z.anteile.flaechen.sued || 0;
  const ths = (z) => z.anteile.miner.m1 || 0;
  const eigeneKauforder = (z) => z.orders.find((o) => o.eigen && o.seite === "kauf") || null;
  const eigeneAusfuehrungen = (z, ergebnis) => {
    const o = eigeneKauforder(z);
    return o && ergebnis && ergebnis.abrechnung ? ergebnis.abrechnung.ausfuehrungen.filter((x) => x.orderId === o.id) : [];
  };

  const schritte = [
    {
      id: "solar", titel: "Solarfläche kaufen", bereich: "solar", ziel: "kaufen-flaeche",
      text: () => "Kaufe " + vorschlag.flaecheKWp + " kWp Solarfläche für je " + f().euro(5000000) +
        " Demoguthaben. Die Sonne liefert dann Strom für Miner und Akku.",
      erfuellt: (z) => flaeche(z) >= vorschlag.flaecheKWp,
    },
    {
      id: "akku", titel: "Akku kaufen", bereich: "akku", ziel: "kaufen-akku",
      text: () => "Kaufe " + vorschlag.akkuKWh + " kWh Akku für " + f().euro(3000000) +
        ". Er speichert Strom, den gerade niemand braucht.",
      erfuellt: (z) => z.anteile.akkuKWh >= vorschlag.akkuKWh,
    },
    {
      id: "miner", titel: "Miner kaufen und einschalten", bereich: "miner",
      ziel: (z) => (ths(z) >= vorschlag.minerTHs ? "miner-schalter" : "kaufen-miner"),
      text: (z) => (ths(z) >= vorschlag.minerTHs
        ? "Schalte den Miner ein. Er läuft ab der nächsten Stunde."
        : "Kaufe " + vorschlag.minerTHs + " TH/s Miner für " + f().euro(1000000) + " und schalte ihn danach ein."),
      erfuellt: (z) => ths(z) >= vorschlag.minerTHs && !!(z.miner.m1 && z.miner.m1.geplantAn),
    },
    {
      id: "abrechnung", titel: "Abrechnung lesen", bereich: "steuerung", ziel: "naechste-stunde",
      text: () => "Die Abrechnung unten zeigt, wohin der Strom dieser Stunde geht. Wechsle mit „Zur nächsten Stunde“: " +
        "dann läuft dein Miner, und die Abrechnung zeigt den Mining-Ertrag in €/kWh neben dem Strompreis.",
      erfuellt: (z) => z.historie.length >= 1 && !!(z.miner.m1 && z.miner.m1.an),
    },
    {
      id: "verkaufen", titel: "Überschuss verkaufen", bereich: "verkauf", ziel: "mindestpreis",
      text: (z, ergebnis) => {
        const a = ergebnis && ergebnis.abrechnung;
        const gebot = a && a.hoechstesGebotMilliJeKWh;
        if (!gebot) return "In dieser Stunde liegt kein Kaufgebot am Demo-Markt vor. Wechsle zur nächsten Stunde und versuche es dort.";
        return "Dein Akku ist voll, der Rest verfällt. Das höchste Gebot dieser Stunde liegt bei " + f().preis(gebot) +
          ". Senke den Mindestpreis auf " + f().preis(gebot) + ": die Abrechnung derselben Stunde zeigt sofort den Verkauf.";
      },
      erfuellt: (z, ergebnis) => !!(ergebnis && ergebnis.abrechnung && ergebnis.abrechnung.verkauftWh > 0),
    },
    {
      id: "kauforder", titel: "Kauforder stellen", bereich: "orders", ziel: "order-stellen",
      text: () => "Stelle eine Kauforder: Richtung „Kaufen“, Preis " + f().preis(vorschlag.kaufPreisMilliJeKWh) +
        ", Menge " + f().kwh(vorschlag.kaufMengeWh) + ". Als Maker zahlst du keine Gebühr.",
      erfuellt: (z) => !!eigeneKauforder(z),
    },
    {
      id: "reservierung", titel: "Reservierung ansehen", bereich: "konto", ziel: "reserviert-guthaben",
      text: (z) => {
        const o = eigeneKauforder(z);
        if (!o) return "Stelle zuerst eine Kauforder, dann siehst du hier ihre Reservierung.";
        return "Deine Kauforder reserviert " + f().euro(z.reserviertGuthabenHc) + " Demoguthaben und " +
          f().kwh(z.akku.reserviertPlatzWh) + " Akkuplatz, bis sie ausgeführt oder storniert ist. Weiter mit „Weiter“.";
      },
      // Nur „Weiter“ rückt vor, es sei denn, der Nutzer ist schon zur nächsten Stunde gegangen.
      erfuellt: (z) => !!eigeneKauforder(z) && z.historie.length >= 2,
    },
    {
      id: "ausfuehrung", titel: "Ausführung ansehen", bereich: "steuerung", ziel: "naechste-stunde",
      text: () => "Wechsle zur nächsten Stunde. Trifft dort ein Verkaufsangebot zu deinem Preis oder darunter ein, " +
        "wird deine Order zu deinem Preis ausgeführt; ein Rest bleibt reserviert.",
      erfuellt: (z, ergebnis) => eigeneAusfuehrungen(z, ergebnis).length > 0,
    },
  ];
  const FERTIG = schritte.length + 1;

  const zielVon = (s, z) => (typeof s.ziel === "function" ? s.ziel(z) : s.ziel);
  const textVon = (s, z, ergebnis) => (typeof s.text === "function" ? s.text(z, ergebnis) : s.text);

  // Nach einer Aktion: solange der aktuelle Schritt erfüllt ist, geht es zum nächsten (AC-28).
  // Weicht der Nutzer ab, bleibt der Schritt stehen. Rückgabe 1 … 8 oder FERTIG.
  function naechsterSchritt(schritt, z, ergebnis) {
    let n = schritt;
    while (n >= 1 && n <= schritte.length && schritte[n - 1].erfuellt(z, ergebnis)) n += 1;
    return n;
  }

  function abschlussText(z, ergebnis) {
    const o = eigeneKauforder(z);
    const aus = eigeneAusfuehrungen(z, ergebnis);
    const menge = aus.reduce((s, x) => s + x.mengeWh, 0);
    const betrag = aus.reduce((s, x) => s + x.betragHc, 0);
    const rest = o ? o.offenWh - menge : 0;
    return (menge
      ? "Deine Kauforder wurde zu " + f().kwh(menge) + " für " + f().euro(betrag) + " ausgeführt" +
        (rest > 0 ? ", " + f().kwh(rest) + " bleiben offen und reserviert. " : ". ")
      : "") + "Die Tour ist zu Ende. Du spielst frei weiter, mit allem, was du aufgebaut hast.";
  }

  return { schritte, FERTIG, vorschlag, zielVon, textVon, naechsterSchritt, abschlussText };
});
