"use strict";
// SM.engine — Rechenkern des SolarMiner-Mockups (Paket SM-1). DOM-frei, UMD, deterministisch:
// keine Zufallszahlen, keine Uhrzeit. Alle Funktionen sind rein und geben neue Objekte zurück.
// Vertrag: docs/schnittstellen.md Abschnitte 2, 4 (inkl. "Formeln") und 5.
(function (root, fabrik) {
  const mod = fabrik(root);
  if (typeof module === "object" && module.exports) module.exports = mod;
  else { root.SM = root.SM || {}; root.SM.engine = mod; }
})(typeof self !== "undefined" ? self : this, function (root) {
  const imKnoten = typeof module === "object" && module.exports;
  const standardKatalog = imKnoten ? require("./szenarien.js") : (root.SM && root.SM.szenarien);

  // --- Rechenregeln ---------------------------------------------------------------------------

  function kopie(x) { return JSON.parse(JSON.stringify(x)); }
  // Geld in Hundertstel-Cent (hc, 1 hc = 0,0001 €), Preise je kWh in m€/kWh (Vertrag §7g):
  // m€/kWh × Wh = 10⁻⁶ € = hc / 100.
  /** Handelswert einer Ausführung in hc. */
  function wertHc(preisMilliJeKWh, mengeWh) { return Math.round(preisMilliJeKWh * mengeWh / 100); }
  /** Was eine Maker-Kauforder an Guthaben reserviert, in hc (aufgerundet, keine Gebühr). */
  function reserveHc(preisMilliJeKWh, mengeWh) { return Math.ceil(preisMilliJeKWh * mengeWh / 100); }
  /** Taker-Gebühr: 1 % des Handelswerts, auf ganze hc aufgerundet. */
  function gebuehrHc(betragHc) { return Math.ceil(betragHc / 100); }

  // Ein wirksames Limit als Bruch zaehler/nenner in m€ je kWh: inkl. Gebühr gilt beim Kauf
  // limit/1,01 und beim Verkauf limit/0,99. Ganzzahlig gerechnet, damit Gleichheit exakt ist.
  function wirksam(seite, t) {
    const nenner = t.inklGebuehr ? (seite === "kauf" ? 101 : 99) : 100;
    return { zaehler: t.limitMilliJeKWh * 100, nenner };
  }
  function vergleicheLimit(x, y) { return x.zaehler * y.nenner - y.zaehler * x.nenner; }
  function preisPasst(seite, preis, w) {
    return seite === "kauf" ? preis * w.nenner <= w.zaehler : preis * w.nenner >= w.zaehler;
  }
  function vergleicheZeit(x, y) {
    if (typeof x === "number" && typeof y === "number") return x - y;
    const a = String(x), b = String(y);
    return a < b ? -1 : a > b ? 1 : 0;
  }

  /**
   * Preisvorrang (AC-13). seite "kauf": Teilnehmer kaufen von Verkaufsangeboten;
   * "verkauf": Teilnehmer verkaufen an Kaufgebote. Teilnehmer { id, limitMilliJeKWh, mengeWh,
   * inklGebuehr }, Angebote { id, preisMilliJeKWh, mengeWh, zeit }.
   * Gruppen nach wirksamem Limit (Kauf: höchstes zuerst, Verkauf: niedrigstes zuerst) nehmen die
   * Angebote in Preisreihenfolge (Kauf: günstigstes, Verkauf: höchstes zuerst; gleicher Preis:
   * ältere zuerst). Innerhalb einer Gruppe wird jedes Angebot proportional zum offenen Bedarf
   * geteilt (Restwattstunden nach größtem Bruchrest, dann Eingabereihenfolge). Die Reihenfolge
   * gilt auch, wenn eine andere Zuteilung mehr umsetzen würde.
   * Rückgabe { fills: [{ teilnehmerId, angebotId, preisMilliJeKWh, mengeWh }] }.
   */
  function zuteilen(seite, teilnehmer, angebote) {
    const offen = angebote.map(function (o, i) { return { o, i, rest: o.mengeWh }; });
    offen.sort(function (x, y) {
      const p = seite === "kauf" ? x.o.preisMilliJeKWh - y.o.preisMilliJeKWh : y.o.preisMilliJeKWh - x.o.preisMilliJeKWh;
      return p || vergleicheZeit(x.o.zeit, y.o.zeit) || x.i - y.i;
    });
    const tn = teilnehmer.map(function (t, i) { return { t, i, w: wirksam(seite, t), rest: t.mengeWh }; });
    tn.sort(function (x, y) {
      const c = vergleicheLimit(x.w, y.w);
      return (seite === "kauf" ? -c : c) || x.i - y.i;
    });
    const fills = [];
    let k = 0;
    while (k < tn.length) {
      let ende = k + 1;
      while (ende < tn.length && vergleicheLimit(tn[ende].w, tn[k].w) === 0) ende++;
      const gruppe = tn.slice(k, ende);
      k = ende;
      for (const ang of offen) {
        const bedarf = gruppe.reduce(function (s, m) { return s + m.rest; }, 0);
        if (bedarf === 0) break;
        if (!preisPasst(seite, ang.o.preisMilliJeKWh, gruppe[0].w)) break; // nur schlechtere folgen
        if (ang.rest === 0) continue;
        const anteile = teile(ang.rest, gruppe);
        gruppe.forEach(function (m, j) {
          if (anteile[j] === 0) return;
          m.rest -= anteile[j];
          ang.rest -= anteile[j];
          fills.push({ teilnehmerId: m.t.id, angebotId: ang.o.id, preisMilliJeKWh: ang.o.preisMilliJeKWh, mengeWh: anteile[j] });
        });
      }
    }
    return { fills };
  }

  // Teilt `verfuegbar` Wh proportional zu m.rest auf; ganzzahlig, Summe exakt.
  function teile(verfuegbar, gruppe) {
    const bedarf = gruppe.reduce(function (s, m) { return s + m.rest; }, 0);
    if (bedarf <= verfuegbar) return gruppe.map(function (m) { return m.rest; });
    const anteile = gruppe.map(function (m) { return Math.floor(verfuegbar * m.rest / bedarf); });
    let uebrig = verfuegbar - anteile.reduce(function (s, x) { return s + x; }, 0);
    const reihe = gruppe.map(function (m, j) { return { j, bruch: (verfuegbar * m.rest) % bedarf }; })
      .sort(function (x, y) { return y.bruch - x.bruch || x.j - y.j; });
    for (let r = 0; uebrig > 0; r++, uebrig--) anteile[reihe[r % reihe.length].j] += 1;
    return anteile;
  }

  // --- Anzeigeformate (Intl, de-DE) -----------------------------------------------------------

  function zahl(wert, min, max) {
    return new Intl.NumberFormat("de-DE", { minimumFractionDigits: min, maximumFractionDigits: max }).format(wert);
  }
  const format = {
    /** hc → "0,0049 €", immer vier Nachkommastellen, exakt (Vertrag §7g). */
    euro: function (hc) { return zahl(hc / 10000, 4, 4) + " €"; },
    /** Wh → "1,2 kWh" (bis zu 3 Nachkommastellen). */
    kwh: function (wh) { return zahl(wh / 1000, 0, 3) + " kWh"; },
    /** m€ je kWh → "0,220 €/kWh". */
    preis: function (milliJeKWh) { return zahl(milliJeKWh / 1000, 3, 3) + " €/kWh"; },
    /** Tausendstel-Sats → "1,171 Demo-Sats" (drei Nachkommastellen, Vertrag §7c). */
    sats: function (msats) { return zahl(msats / 1000, 3, 3) + " Demo-Sats"; },
  };

  // --- Engine über einem Katalog --------------------------------------------------------------

  function erzeuge(K) {
    function ergebnis(ok, zustand, fehler) {
      const r = { ok, zustand };
      if (fehler) r.fehler = fehler;
      return r;
    }
    function ganzPositiv(x) { return Number.isInteger(x) && x > 0; }
    function ganzNichtNegativ(x) { return Number.isInteger(x) && x >= 0; }
    function akkuFreiWh(z) {
      return z.anteile.akkuKWh * 1000 - z.akku.inhaltWh - z.akku.reserviertPlatzWh;
    }
    function naechsteOrderNr(z) {
      let max = 0;
      const pruefe = function (id) { const m = /^e(\d+)$/.exec(String(id)); if (m) max = Math.max(max, Number(m[1])); };
      z.orders.forEach(function (o) { pruefe(o.id); });
      z.historie.forEach(function (a) { (a.ausfuehrungen || []).forEach(function (x) { pruefe(x.orderId); }); });
      return max + 1;
    }
    function bedarfJeModell(z, schalter) {
      return K.standort.minerModelle
        .filter(function (m) { return z.miner[m.id] && z.miner[m.id][schalter] && (z.anteile.miner[m.id] || 0) > 0; })
        .map(function (m) { const ths = z.anteile.miner[m.id]; return { modell: m, ths, bedarfWh: ths * m.whJeTHsUndStunde }; })
        // effizienteste zuerst: weniger Wh je TH/s
        .sort(function (x, y) { return x.modell.whJeTHsUndStunde - y.modell.whJeTHsUndStunde || (x.modell.id < y.modell.id ? -1 : 1); });
    }
    function solarWh(z, jeKWp) {
      return K.standort.flaechen.reduce(function (s, f) {
        return s + (z.anteile.flaechen[f.id] || 0) * ((jeKWp && jeKWp[f.id]) || 0);
      }, 0);
    }
    function deckung(geliefert, bedarf) { return bedarf === 0 ? 0 : Math.floor(geliefert * 100 / bedarf); }

    function neuerZustand(startId) {
      if (!K.start[startId]) throw new Error("Unbekannter Startzustand: " + startId);
      return kopie(K.start[startId]);
    }

    function kaufeAnteil(z, art, id, anzahl) {
      if (!ganzPositiv(anzahl)) return ergebnis(false, kopie(z), "ungueltige-anzahl");
      const preis = anteilPreis(art, id);
      if (preis === null) return ergebnis(false, kopie(z), "unbekannt");
      const kosten = preis * anzahl;
      if (kosten > z.guthabenHc) return ergebnis(false, kopie(z), "guthaben-reicht-nicht");
      const n = kopie(z);
      n.guthabenHc -= kosten;
      if (art === "flaeche") n.anteile.flaechen[id] = (n.anteile.flaechen[id] || 0) + anzahl;
      else if (art === "akku") n.anteile.akkuKWh += anzahl;
      else {
        n.anteile.miner[id] = (n.anteile.miner[id] || 0) + anzahl;
        if (!n.miner[id]) n.miner[id] = { an: false, geplantAn: false };
      }
      return ergebnis(true, n);
    }

    // Preis je Einheit einer Anteilsart oder null, wenn Art oder Id unbekannt sind.
    function anteilPreis(art, id) {
      if (art === "flaeche") {
        const f = K.standort.flaechen.find(function (x) { return x.id === id; });
        return f ? f.preisJeKWpHc : null;
      }
      if (art === "akku") return K.standort.akku.preisJeKWhHc;
      if (art === "miner") {
        const m = K.standort.minerModelle.find(function (x) { return x.id === id; });
        return m ? m.preisJeTHsHc : null;
      }
      return null;
    }

    // Gibt Anteile zum vollen Kaufpreis zurück (AC-26). Der Akku darf nicht unter Inhalt und
    // reservierten Platz schrumpfen; ein Miner ohne Bestand ist aus.
    function reduziereAnteil(z, art, id, anzahl) {
      if (!ganzPositiv(anzahl)) return ergebnis(false, kopie(z), "ungueltige-anzahl");
      const preis = anteilPreis(art, id);
      if (preis === null) return ergebnis(false, kopie(z), "unbekannt");
      const bestand = art === "flaeche" ? (z.anteile.flaechen[id] || 0)
        : art === "akku" ? z.anteile.akkuKWh : (z.anteile.miner[id] || 0);
      if (anzahl > bestand) return ergebnis(false, kopie(z), "bestand-reicht-nicht");
      if (art === "akku" && (bestand - anzahl) * 1000 < z.akku.inhaltWh + z.akku.reserviertPlatzWh) {
        return ergebnis(false, kopie(z), "akku-belegt");
      }
      const n = kopie(z);
      n.guthabenHc += preis * anzahl;
      if (art === "flaeche") n.anteile.flaechen[id] = bestand - anzahl;
      else if (art === "akku") n.anteile.akkuKWh = bestand - anzahl;
      // Der Schalter bleibt unverändert (§5, Entscheid G zu B2): bei Bestand 0 ist der Bedarf 0,
      // und Zurückkaufen ergibt wieder denselben Zustand (§7b).
      else n.anteile.miner[id] = bestand - anzahl;
      return ergebnis(true, n);
    }

    // Was ein voll versorgter Miner je kWh erwirtschaftet, in m€/kWh (AC-27, Vertrag §7c):
    // msat × 1000 × Kurs / (Wh je TH/s × 10^8), abgerundet. 1 Sat = Kurs / 10^8 €.
    function minerWertMilliJeKWh(stundeId, modellId) {
      const s = K.stunden[stundeId];
      if (!s) throw new Error("Unbekannte Stunde: " + stundeId);
      const m = K.standort.minerModelle.find(function (x) { return x.id === modellId; });
      if (!m) throw new Error("Unbekanntes Minermodell: " + modellId);
      return Math.floor(s.msatsJeTHs * 1000 * K.demoKursEuroJeBTC / (m.whJeTHsUndStunde * 100000000));
    }

    function schalteMiner(z, modellId, an) {
      if (!K.standort.minerModelle.some(function (m) { return m.id === modellId; })) {
        return ergebnis(false, kopie(z), "unbekannt");
      }
      const n = kopie(z);
      n.miner[modellId] = n.miner[modellId] || { an: false, geplantAn: false };
      n.miner[modellId].geplantAn = !!an; // wirkt erst beim Übergang zur nächsten Stunde
      return ergebnis(true, n);
    }

    function stelleOrder(z, eingabe) {
      const e = eingabe || {};
      if ((e.seite !== "kauf" && e.seite !== "verkauf") || !ganzPositiv(e.preisMilliJeKWh) || !ganzPositiv(e.mengeWh)) {
        return ergebnis(false, kopie(z), "ungueltige-eingabe");
      }
      const n = kopie(z);
      if (e.seite === "kauf") {
        const reserve = reserveHc(e.preisMilliJeKWh, e.mengeWh);
        if (reserve > n.guthabenHc) return ergebnis(false, kopie(z), "guthaben-reicht-nicht");
        if (e.mengeWh > akkuFreiWh(n)) return ergebnis(false, kopie(z), "akkuplatz-reicht-nicht");
        n.guthabenHc -= reserve;
        n.reserviertGuthabenHc += reserve;
        n.akku.reserviertPlatzWh += e.mengeWh;
      } else {
        if (n.akku.inhaltWh - n.akku.reserviertEnergieWh < e.mengeWh) return ergebnis(false, kopie(z), "energie-reicht-nicht");
        n.akku.reserviertEnergieWh += e.mengeWh;
      }
      const nr = naechsteOrderNr(n);
      n.orders.push({ id: "e" + nr, seite: e.seite, preisMilliJeKWh: e.preisMilliJeKWh, mengeWh: e.mengeWh,
        offenWh: e.mengeWh, zeit: nr, eigen: true });
      return ergebnis(true, n);
    }

    function storniere(z, orderId) {
      const o = z.orders.find(function (x) { return x.id === orderId && x.eigen; });
      if (!o) return ergebnis(false, kopie(z), "unbekannte-order");
      const n = kopie(z);
      if (o.seite === "kauf") {
        const reserve = reserveHc(o.preisMilliJeKWh, o.offenWh);
        n.guthabenHc += reserve;
        n.reserviertGuthabenHc -= reserve;
        n.akku.reserviertPlatzWh -= o.offenWh;
      } else {
        n.akku.reserviertEnergieWh -= o.offenWh;
      }
      n.orders = n.orders.filter(function (x) { return x.id !== orderId; });
      return ergebnis(true, n);
    }

    function setzeAutomatik(z, teil) {
      const istObjekt = function (x) { return x !== null && typeof x === "object" && !Array.isArray(x); };
      const t = teil === undefined ? {} : teil;
      if (!istObjekt(t) || ("verkauf" in t && !istObjekt(t.verkauf)) || ("zukauf" in t && !istObjekt(t.zukauf))) {
        return ergebnis(false, kopie(z), "ungueltige-eingabe");
      }
      const v = t.verkauf || {}, k = t.zukauf || {};
      const ungueltig =
        ("aktiv" in v && typeof v.aktiv !== "boolean") ||
        ("inklGebuehr" in v && typeof v.inklGebuehr !== "boolean") ||
        ("mindestpreisMilliJeKWh" in v && !ganzNichtNegativ(v.mindestpreisMilliJeKWh)) ||
        ("akkuSchwelleProzent" in v && !(ganzNichtNegativ(v.akkuSchwelleProzent) && v.akkuSchwelleProzent <= 100)) ||
        ("aktiv" in k && typeof k.aktiv !== "boolean") ||
        ("inklGebuehr" in k && typeof k.inklGebuehr !== "boolean") ||
        ("hoechstpreisMilliJeKWh" in k && !ganzNichtNegativ(k.hoechstpreisMilliJeKWh));
      if (ungueltig) return ergebnis(false, kopie(z), "ungueltige-eingabe");
      const n = kopie(z);
      ["aktiv", "mindestpreisMilliJeKWh", "akkuSchwelleProzent", "inklGebuehr"].forEach(function (s) {
        if (s in v) n.automatik.verkauf[s] = v[s];
      });
      ["aktiv", "hoechstpreisMilliJeKWh", "inklGebuehr"].forEach(function (s) {
        if (s in k) n.automatik.zukauf[s] = k[s];
      });
      return ergebnis(true, n);
    }

    function simuliereStunde(z) {
      if (z.stunde === null || z.stunde === undefined) {
        return { zustand: kopie(z), abrechnung: null, meldung: "Keine weitere Beispielstunde vorhanden." };
      }
      const s = K.stunden[z.stunde];
      if (!s) throw new Error("Unbekannte Stunde: " + z.stunde);
      const n = kopie(z);
      const ausfuehrungen = [];
      let zugekauftWh = 0, zukaufKostenHc = 0, verkauftWh = 0, verkaufErloesHc = 0;
      let gebuehrenHc = 0, verkaufGebuehrenHc = 0;

      // 1. Fremde Orders der Stunde treffen in ihrer Zeitfolge als Taker auf eigene Maker-Orders
      //    und werden zum Maker-Preis ohne Gebühr ausgeführt.
      const fremd = (s.fremdOrders || []).map(function (o, i) { return { o, i, rest: o.mengeWh }; })
        .sort(function (x, y) { return vergleicheZeit(x.o.zeit, y.o.zeit) || x.i - y.i; });
      fremd.forEach(function (f) {
        const eigene = n.orders.filter(function (o) { return o.eigen && o.offenWh > 0 && o.seite !== f.o.seite; });
        if (eigene.length === 0) return;
        const r = zuteilen(f.o.seite, [{ id: f.o.id, limitMilliJeKWh: f.o.preisMilliJeKWh, mengeWh: f.rest, inklGebuehr: false }],
          eigene.map(function (o) { return { id: o.id, preisMilliJeKWh: o.preisMilliJeKWh, mengeWh: o.offenWh, zeit: o.zeit }; }));
        r.fills.forEach(function (fill) {
          const o = n.orders.find(function (x) { return x.id === fill.angebotId; });
          let betrag;
          f.rest -= fill.mengeWh;
          if (o.seite === "kauf") {
            // Vertrag §4: eine Maker-Kauf-Ausführung zahlt genau die frei werdende Reserve, damit
            // Σ Zahlungen + Restreserve = Anfangsreserve gilt und freies Guthaben nie negativ wird.
            const reserveVorher = reserveHc(o.preisMilliJeKWh, o.offenWh);
            o.offenWh -= fill.mengeWh;
            const reserveNachher = reserveHc(o.preisMilliJeKWh, o.offenWh);
            betrag = reserveVorher - reserveNachher;
            n.reserviertGuthabenHc -= betrag;
            n.akku.reserviertPlatzWh -= fill.mengeWh;
            n.akku.inhaltWh += fill.mengeWh;
            zugekauftWh += fill.mengeWh;
            zukaufKostenHc += betrag;
          } else {
            betrag = wertHc(o.preisMilliJeKWh, fill.mengeWh);
            o.offenWh -= fill.mengeWh;
            n.akku.reserviertEnergieWh -= fill.mengeWh;
            n.akku.inhaltWh -= fill.mengeWh;
            n.guthabenHc += betrag;
            verkauftWh += fill.mengeWh;
            verkaufErloesHc += betrag;
          }
          ausfuehrungen.push({ orderId: o.id, seite: o.seite, preisMilliJeKWh: o.preisMilliJeKWh, mengeWh: fill.mengeWh,
            betragHc: betrag, gebuehrHc: 0, rolle: "maker" });
        });
      });
      n.orders = n.orders.filter(function (o) { return o.offenWh > 0; });
      const restFremd = function (seite) {
        return fremd.filter(function (f) { return f.o.seite === seite && f.rest > 0; })
          .map(function (f) { return { id: f.o.id, preisMilliJeKWh: f.o.preisMilliJeKWh, mengeWh: f.rest, zeit: f.o.zeit, ref: f }; });
      };

      // 2. Verbrauch (für die simulierte Stunde zählt miner.an): Solar, dann ungesperrte Akkuenergie, dann automatischer Zukauf.
      const solar = solarWh(n, s.solarWhJeKWp);
      const modelle = bedarfJeModell(n, "an");
      const bedarfWh = modelle.reduce(function (x, m) { return x + m.bedarfWh; }, 0);
      const ausSolar = Math.min(solar, bedarfWh);
      let fehlt = bedarfWh - ausSolar;
      const ausAkku = Math.min(n.akku.inhaltWh - n.akku.reserviertEnergieWh, fehlt);
      n.akku.inhaltWh -= ausAkku;
      fehlt -= ausAkku;
      let ausZukauf = 0;
      const zk = n.automatik.zukauf;
      if (fehlt > 0 && zk.aktiv) {
        const angebote = restFremd("verkauf");
        const r = zuteilen("kauf", [{ id: "zukauf", limitMilliJeKWh: zk.hoechstpreisMilliJeKWh, mengeWh: fehlt,
          inklGebuehr: zk.inklGebuehr }], angebote);
        for (const fill of r.fills) {
          let menge = fill.mengeWh;
          while (menge > 0) { // nur so viel, wie das freie Guthaben samt Gebühr trägt
            const w = wertHc(fill.preisMilliJeKWh, menge);
            if (w + gebuehrHc(w) <= n.guthabenHc) break;
            menge--;
          }
          if (menge === 0) break;
          const w = wertHc(fill.preisMilliJeKWh, menge), geb = gebuehrHc(w);
          n.guthabenHc -= w + geb;
          angebote.find(function (x) { return x.id === fill.angebotId; }).ref.rest -= menge;
          ausZukauf += menge;
          zugekauftWh += menge;
          zukaufKostenHc += w;
          gebuehrenHc += geb;
          ausfuehrungen.push({ orderId: fill.angebotId, seite: "kauf", preisMilliJeKWh: fill.preisMilliJeKWh, mengeWh: menge,
            betragHc: w, gebuehrHc: geb, rolle: "taker" });
          if (menge < fill.mengeWh) break;
        }
      }
      const geliefertWh = ausSolar + ausAkku + ausZukauf;
      let verteilbar = geliefertWh, miningMsats = 0;
      modelle.forEach(function (m) { // effizienteste zuerst versorgen
        const bekommt = Math.min(verteilbar, m.bedarfWh);
        verteilbar -= bekommt;
        miningMsats += Math.floor(m.ths * s.msatsJeTHs * bekommt / m.bedarfWh);
      });

      // 3. Überschuss: speichern bis zur Akkuschwelle, dann automatischer Verkauf als Taker,
      //    Unverkauftes in den restlichen freien Platz, der Rest verfällt.
      const ueberschuss = solar - ausSolar;
      const vk = n.automatik.verkauf;
      const kapazitaet = n.anteile.akkuKWh * 1000;
      const grenzeFrei = Math.floor(kapazitaet * (100 - vk.akkuSchwelleProzent) / 100);
      const speicher1 = Math.min(ueberschuss, Math.max(0, akkuFreiWh(n) - grenzeFrei));
      n.akku.inhaltWh += speicher1;
      let rest = ueberschuss - speicher1;
      const gebote = restFremd("kauf");
      const hoechstesGebot = gebote.length ? Math.max.apply(null, gebote.map(function (x) { return x.preisMilliJeKWh; })) : null;
      let grund = null;
      if (ueberschuss === 0) grund = "kein-ueberschuss";
      else if (rest === 0) grund = "akku-schwelle-nicht-erreicht";
      else if (!vk.aktiv) grund = "verkauf-inaktiv";
      else if (gebote.length === 0) grund = "keine-gebote";
      else {
        const r = zuteilen("verkauf", [{ id: "verkauf", limitMilliJeKWh: vk.mindestpreisMilliJeKWh, mengeWh: rest,
          inklGebuehr: vk.inklGebuehr }], gebote);
        if (r.fills.length === 0) grund = "gebot-unter-mindestpreis";
        r.fills.forEach(function (fill) {
          const w = wertHc(fill.preisMilliJeKWh, fill.mengeWh), geb = gebuehrHc(w);
          gebote.find(function (x) { return x.id === fill.angebotId; }).ref.rest -= fill.mengeWh;
          rest -= fill.mengeWh;
          n.guthabenHc += w - geb;
          verkauftWh += fill.mengeWh;
          verkaufErloesHc += w;
          gebuehrenHc += geb;
          verkaufGebuehrenHc += geb;
          ausfuehrungen.push({ orderId: fill.angebotId, seite: "verkauf", preisMilliJeKWh: fill.preisMilliJeKWh,
            mengeWh: fill.mengeWh, betragHc: w, gebuehrHc: geb, rolle: "taker" });
        });
      }
      const speicher2 = Math.min(rest, Math.max(0, akkuFreiWh(n)));
      n.akku.inhaltWh += speicher2;
      rest -= speicher2;

      const abrechnung = {
        stunde: s.id, beginn: s.beginn, ende: s.ende,
        solarWh: solar, verbrauchWh: geliefertWh, gespeichertWh: speicher1 + speicher2,
        zugekauftWh, zukaufKostenHc, verkauftWh, verkaufErloesHc,
        gebuehrenHc, gutschriftHc: verkaufErloesHc - verkaufGebuehrenHc,
        verfallenWh: rest, deckungProzent: deckung(geliefertWh, bedarfWh), miningMsats, msatsJeTHs: s.msatsJeTHs,
        ausfuehrungen, nichtVerkauftGrund: grund, hoechstesGebotMilliJeKWh: hoechstesGebot,
      };
      // 4. Übergang zur nächsten Stunde: geplante Schaltungen werden wirksam (AC-06, 7a Punkt 4).
      Object.keys(n.miner).forEach(function (id) { n.miner[id].an = n.miner[id].geplantAn; });
      n.msatsGesamt += miningMsats;
      n.historie.push(abrechnung);
      n.stunde = s.naechste;
      return { zustand: n, abrechnung: kopie(abrechnung),
        meldung: meldung(abrechnung, { bedarfWh, mindestpreisMilliJeKWh: vk.mindestpreisMilliJeKWh, inklGebuehr: vk.inklGebuehr }) };
    }

    function vorschau(z) {
      if (z.stunde === null || z.stunde === undefined) return null;
      const s = K.stunden[z.stunde];
      if (!s) throw new Error("Unbekannte Stunde: " + z.stunde);
      const prognose = s.prognose || { solarWhJeKWp: s.solarWhJeKWp };
      const solarGeschaetzt = solarWh(z, prognose.solarWhJeKWp);
      const bedarf = bedarfJeModell(z, "an").reduce(function (x, m) { return x + m.bedarfWh; }, 0);
      const verfuegbar = solarGeschaetzt + z.akku.inhaltWh - z.akku.reserviertEnergieWh;
      return {
        stunde: s.id, beginn: s.beginn, ende: s.ende,
        miningSatz: { msatsJeTHs: s.msatsJeTHs, feststehend: true },
        deckung: { prozent: deckung(Math.min(verfuegbar, bedarf), bedarf), geschaetzt: true },
        solarWhGeschaetzt: solarGeschaetzt,
      };
    }

    return { neuerZustand, kaufeAnteil, reduziereAnteil, minerWertMilliJeKWh, schalteMiner, stelleOrder, storniere, setzeAutomatik, simuliereStunde,
      vorschau, zuteilen, erzeuge, format };
  }

  // Sachliche Ergebnismeldung der Stunde.
  function meldung(a, extra) {
    const teile = [];
    const takerVerkauf = a.ausfuehrungen.filter(function (x) { return x.seite === "verkauf"; });
    if (a.verkauftWh > 0) {
      const preise = takerVerkauf.map(function (x) { return x.preisMilliJeKWh; })
        .filter(function (p, i, alle) { return alle.indexOf(p) === i; });
      teile.push(format.kwh(a.verkauftWh) + (preise.length === 1 ? " zu " + format.preis(preise[0]) : "") +
        " verkauft, " + format.euro(a.gutschriftHc) + " gutgeschrieben.");
    } else if (a.nichtVerkauftGrund === "gebot-unter-mindestpreis") {
      const gebot = "Kein Verkauf: das höchste Gebot " + format.preis(a.hoechstesGebotMilliJeKWh);
      if (extra.inklGebuehr) {
        // Wirksame Schwelle: kleinstes ganzes Gebot p mit p × 0,99 ≥ Mindestpreis (wie preisPasst).
        const schwelle = Math.ceil(extra.mindestpreisMilliJeKWh * 100 / 99);
        teile.push(gebot + " liegt unter " + format.preis(schwelle) + ", dem kleinsten Gebot, das nach 1 % Gebühr" +
          " deinen Mindestpreis " + format.preis(extra.mindestpreisMilliJeKWh) + " erreicht.");
      } else {
        teile.push(gebot + " liegt unter deinem Mindestpreis " + format.preis(extra.mindestpreisMilliJeKWh) + ".");
      }
    } else if (a.nichtVerkauftGrund === "keine-gebote") {
      teile.push("Kein Verkauf: im Orderbuch gibt es keine Kaufgebote.");
    } else if (a.nichtVerkauftGrund === "verkauf-inaktiv") {
      teile.push("Kein Verkauf: der automatische Verkauf ist ausgeschaltet.");
    } else if (a.nichtVerkauftGrund === "akku-schwelle-nicht-erreicht") {
      teile.push("Überschuss im Akku gespeichert, die Akkuschwelle ist nicht erreicht.");
    }
    if (a.zugekauftWh > 0) teile.push(format.kwh(a.zugekauftWh) + " zugekauft für " + format.euro(a.zukaufKostenHc) + ".");
    if (extra.bedarfWh > 0) teile.push(format.sats(a.miningMsats) + " gutgeschrieben (Deckung " + a.deckungProzent + " %).");
    if (a.verfallenWh > 0) teile.push(format.kwh(a.verfallenWh) + " Überschuss verfallen.");
    if (teile.length === 0) teile.push("Stunde " + a.beginn + "–" + a.ende + " abgerechnet, keine Bewegung.");
    return teile.join(" ");
  }

  const standard = standardKatalog ? erzeuge(standardKatalog) : { erzeuge, format };
  return standard;
});
