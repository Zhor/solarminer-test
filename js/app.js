"use strict";
// Paket SM-2 · Oberfläche des Demo-Mockups. Schnittstelle: docs/schnittstellen.md (Abschnitte 4, 5, 8, 9).
window.SM = window.SM || {};

(function (SM) {
  const E = () => SM.engine;
  const kopie = (o) => JSON.parse(JSON.stringify(o));

  // ── Formatierung (Abschnitt 2: intern ganzzahlig, Anzeige deutsch) ──
  const nf2 = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const nf3 = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
  const nfKWh = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 3 });
  const nf0 = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 });
  // Kaufmännisch auf Cent: über ganze Cent runden, damit keine Gleitkomma-Reste entscheiden.
  const euro = (milli) => nf2.format(Math.round(milli / 10) / 100) + " €";
  const preis = (milliJeKWh) => nf3.format(milliJeKWh / 1000) + " €/kWh";
  const kwh = (wh) => nfKWh.format(wh / 1000) + " kWh";
  const sats = (n) => nf0.format(n) + " Demo-Sats";
  const prozent = (p) => nf0.format(p) + " %";

  // Eingabe „0,200" oder „0.2" → ganze Tausendstel (m€ je kWh bzw. Wh). null bei ungültiger Eingabe.
  function leseTausendstel(text) {
    const t = String(text).trim().replace(",", ".");
    if (!/^\d+(\.\d{0,3})?$/.test(t)) return null;
    return Math.round(Number(t) * 1000);
  }
  // Wert für ein Zahlenfeld (Abschnitt 7a: type=number, Punkt als Dezimaltrenner).
  const zeigeTausendstel = (n) => (n / 1000).toFixed(3);
  const ZAHL_TAUSENDSTEL = { type: "number", step: "0.001", min: "0", inputmode: "decimal" };

  // ── Zustand ──
  let zustand = null;           // Demo-Stand (Abschnitt 4)
  // orderAenderungen: eigene Orders, die nach dem gesicherten Eingang gestellt oder storniert
  // wurden. „Erneut simulieren" setzt sie nicht zurück (Abschnitt 7a, Punkt 2).
  let ui = { ansicht: "einstieg", modus: null, kapitel: null, eingangszustand: null, orderAenderungen: [] };
  let ergebnis = null;          // { abrechnung, meldung, eingang } der zuletzt simulierten Stunde
  let aktionsHinweis = "";      // Rückmeldung zu Kauf, Order, Eingaben

  const simuliert = () => !!ui.eingangszustand;

  function sichere() {
    if (!SM.speicher) return;
    if (zustand) SM.speicher.speichere("demo", zustand);
    SM.speicher.speichereUi({ ansicht: ui.ansicht, modus: ui.modus, kapitel: ui.kapitel, eingangszustand: ui.eingangszustand,
      orderAenderungen: ui.orderAenderungen });
  }

  // Einstellungen = was der Nutzer zwischen zwei Läufen derselben Stunde ändern darf:
  // Automatik, geplante Minerschaltung und die seit dem Eingang gestellten oder stornierten
  // eigenen Orders. Solar, Guthaben, Reservierungen, Akku und Sats kommen aus dem Eingang.
  function mitEinstellungen(eingang, quelle) {
    let z = kopie(eingang);
    z.automatik = kopie(quelle.automatik);
    Object.keys(z.miner).forEach((id) => {
      if (quelle.miner[id]) z.miner[id].geplantAn = quelle.miner[id].geplantAn;
    });
    (ui.orderAenderungen || []).forEach((a) => {
      const r = a.art === "stelle" ? E().stelleOrder(z, a.order) : E().storniere(z, a.id);
      if (!r.ok) return;
      // Die Engine vergibt die Order-Id; die neue Id gehört ab jetzt zu diesem Eintrag.
      if (a.art === "stelle") a.id = neueOrderId(z, r.zustand);
      z = r.zustand;
    });
    return z;
  }
  const neueOrderId = (vorher, nachher) => {
    const alt = new Set(vorher.orders.map((o) => o.id));
    const neu = nachher.orders.find((o) => !alt.has(o.id));
    return neu ? neu.id : null;
  };
  function rechne(eingang) {
    const r = E().simuliereStunde(eingang);
    zustand = r.zustand;
    ergebnis = { abrechnung: r.abrechnung, meldung: r.meldung, eingang };
    geaendertSeitLauf = false;
  }

  // ── Aktionen ──
  let geaendertSeitLauf = false;  // Einstellung nach dem letzten Lauf geändert (nur Hinweistext)

  function nachAktion() { sichere(); zeige(); }

  function anwenden(r) {
    if (r && r.ok) {
      zustand = r.zustand; aktionsHinweis = "";
      if (simuliert()) geaendertSeitLauf = true;
    } else aktionsHinweis = (r && r.fehler) || "Diese Aktion ist gerade nicht möglich.";
    nachAktion();
    return !!(r && r.ok);
  }

  const leererUi = (ueber) => Object.assign({ ansicht: "einstieg", modus: null, kapitel: null, eingangszustand: null, orderAenderungen: [] }, ueber);

  const aktionen = {
    tutorialStarten() {
      ui.modus = "tutorial"; ui.ansicht = "tutorial";
      if (!zustand || !zustand.tutorial || !zustand.tutorial.kapitel) aktionen.waehleKapitel(1);
      else { ui.kapitel = zustand.tutorial.kapitel; nachAktion(); }
    },
    freiStarten() {
      zustand = E().neuerZustand("frei");
      ui = leererUi({ ansicht: "mix", modus: "frei" });
      ergebnis = null; aktionsHinweis = "";
      nachAktion();
    },
    waehleKapitel(n) {
      zustand = SM.tutorial.starte(n, zustand);
      ui = leererUi({ ansicht: "tutorial", modus: "tutorial", kapitel: n });
      ergebnis = null; aktionsHinweis = "";
      nachAktion();
    },
    schliesseKapitelAb() {
      if (zustand && ui.kapitel) zustand = SM.tutorial.schliesseAb(zustand, ui.kapitel);
      nachAktion();
    },
    weiterspielen() {
      // Entscheid 03.12.: der Stand bleibt; nur der Modus wechselt.
      if (zustand && ui.modus === "tutorial" && ui.kapitel) zustand = SM.tutorial.schliesseAb(zustand, ui.kapitel);
      const warFrei = ui.modus === "frei";
      ui.modus = "frei"; ui.ansicht = "mix"; ui.kapitel = null;
      if (zustand && zustand.tutorial) zustand = Object.assign({}, zustand, { tutorial: Object.assign({}, zustand.tutorial, { kapitel: null }) });
      nachAktion();
      // Im freien Modus bleibt die Ansicht; der Fokus springt zurück an den Anfang des Anlagenmix.
      if (warFrei) { container.mix.setAttribute("tabindex", "-1"); container.mix.focus(); }
    },
    echterStandort() {
      ui.ansicht = "standort-echt";
      nachAktion();
    },
    zurueckZurDemo() {
      if (ui.ansicht !== "standort-echt") return;
      ui.ansicht = ui.modus === "tutorial" ? "tutorial" : "mix";
      nachAktion();
    },
    kaufe(art) {
      if (simuliert()) return;
      const s = SM.szenarien.standort;
      const id = art === "flaeche" ? s.flaechen[0].id : art === "miner" ? s.minerModelle[0].id : null;
      anwenden(E().kaufeAnteil(zustand, art, id, 1));
    },
    schalteMiner(an) { anwenden(E().schalteMiner(zustand, SM.szenarien.standort.minerModelle[0].id, an)); },
    setzeAutomatik(teil) { anwenden(E().setzeAutomatik(zustand, teil)); },
    stelleOrder(order) {
      const vorher = zustand;
      const r = E().stelleOrder(zustand, order);
      if (r.ok && simuliert()) ui.orderAenderungen.push({ art: "stelle", order, id: neueOrderId(vorher, r.zustand) });
      anwenden(r);
    },
    storniere(id) {
      const r = E().storniere(zustand, id);
      if (r.ok && simuliert()) {
        const i = ui.orderAenderungen.findIndex((a) => a.art === "stelle" && a.id === id);
        if (i >= 0) ui.orderAenderungen.splice(i, 1);   // erst nach dem Eingang gestellt: hebt sich auf
        else ui.orderAenderungen.push({ art: "storno", id });
      }
      anwenden(r);
    },
    simulieren() {
      if (simuliert() || !zustand.stunde) return;
      ui.eingangszustand = kopie(zustand);
      ui.orderAenderungen = [];
      rechne(kopie(ui.eingangszustand));
      aktionsHinweis = "";
      nachAktion();
    },
    erneutSimulieren() {
      if (!simuliert()) return;
      rechne(mitEinstellungen(ui.eingangszustand, zustand));
      aktionsHinweis = "";
      nachAktion();
    },
    naechsteStunde() {
      if (!simuliert()) return;
      // Abschnitt 7a, Punkt 4: geplantAn wird beim Übergang zur nächsten Stunde zu an.
      const z = kopie(zustand);
      Object.values(z.miner).forEach((m) => { m.an = !!m.geplantAn; });
      zustand = z;
      ui.eingangszustand = null;
      ui.orderAenderungen = [];
      ergebnis = Object.assign({}, ergebnis, { meldung: "" });
      if (ui.modus === "tutorial" && ui.kapitel && !zustand.stunde) zustand = SM.tutorial.schliesseAb(zustand, ui.kapitel);
      nachAktion();
    }
  };

  // ── DOM-Helfer ──
  function el(tag, attrs, kinder) {
    const e = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([k, v]) => {
      if (k === "text") { if (v != null) e.textContent = v; }
      else if (v !== false && v != null) e.setAttribute(k, v === true ? "" : v);
    });
    (kinder || []).forEach((k) => e.appendChild(typeof k === "string" ? document.createTextNode(k) : k));
    return e;
  }
  const knopf = (testid, text, klick, klasse) => {
    const b = el("button", { type: "button", class: klasse || "knopf", "data-testid": testid, text });
    b.addEventListener("click", klick);
    return b;
  };
  // Leerzeichen zwischen Tabellenzellen, damit auch textContent lesbar bleibt („Kauf 0,220 €/kWh“
  // statt „Kauf0,220 €/kWh“), wie bei einer von Hand geschriebenen Tabelle.
  const mitAbstand = (kinder) => kinder.flatMap((k, i) => (i ? [" ", k] : [k]));
  const tid = (id) => document.querySelector('[data-testid="' + id + '"]');
  const setzeText = (id, text) => { const e = tid(id); if (e) e.textContent = text; };

  const container = {};
  let aktualisiereTutorial = null;

  // ── Einstieg ──
  function baueEinstieg(c) {
    c.append(
      el("div", { class: "einstieg-buehne" }, [
        el("p", { class: "einstieg-ort", text: "Demo-Standort Sonnenfeld" }),
        el("h1", { text: "Sonne rein, Sats raus, Stunde für Stunde." }),
        el("p", { class: "einstieg-text", text: "Stell dir aus Solarfläche, Akku und Miner ein kleines Portfolio zusammen und sieh in jeder Beispielstunde, wohin dein Strom geht. Alles mit Demoguthaben am Demo-Markt, ohne echtes Geld." }),
        el("div", { class: "knopfreihe" }, [
          knopf("einstieg-tutorial", "Tutorial starten", aktionen.tutorialStarten, "knopf knopf-hell"),
          knopf("einstieg-frei", "Ohne Vorschläge starten", aktionen.freiStarten, "knopf knopf-rand")
        ])
      ]),
      el("ul", { class: "einstieg-fakten" }, [
        el("li", {}, [el("strong", { text: "1.000,00 € Demoguthaben" }), " zum Start im freien Modus"]),
        el("li", {}, [el("strong", { text: "Beispielstunden" }), ", die bei gleichen Einstellungen gleich ausgehen"]),
        el("li", {}, [el("strong", { text: "Drei Kapitel" }), " zu Mining, Verkauf und Handel am Demo-Markt"])
      ])
    );
  }

  // ── Anlagenmix ──
  function eingabe(testid, label, hilfe, beiAenderung, attrs) {
    const id = "f-" + testid;
    const input = el("input", Object.assign({ id, "data-testid": testid, type: "text", inputmode: "decimal", autocomplete: "off", "aria-describedby": hilfe ? id + "-h" : null }, attrs || {}));
    input.addEventListener("change", () => beiAenderung(input));
    return el("div", { class: "feld" }, [
      el("label", { for: id, text: label }), input,
      hilfe ? el("p", { class: "feld-hilfe", id: id + "-h", text: hilfe }) : el("span")
    ]);
  }

  function baueMix(c) {
    const s = SM.szenarien.standort;
    const fl = s.flaechen[0]; const mm = s.minerModelle[0];

    const kopf = el("div", { class: "mix-kopf" }, [
      el("h2", { text: "Dein Demo-Portfolio" }),
      el("dl", { class: "konto" }, [
        el("div", {}, [el("dt", { text: "Frei verfügbar" }), el("dd", { "data-testid": "guthaben" })]),
        el("div", {}, [el("dt", { text: "Für Orders reserviert" }), el("dd", { "data-testid": "reserviert-guthaben" })])
      ]),
      el("p", { class: "aktions-hinweis", role: "status", id: "aktions-hinweis" })
    ]);

    // zeilen: [Beschriftung, testid] für Werte, die sich ändern, oder [Beschriftung, null, fester Text].
    const karte = (bereich, titel, zeilen, kaufTestid, kaufText, kaufArt, extra) =>
      el("article", { class: "anlage", "data-bereich": bereich }, [
        el("h3", { text: titel }),
        el("dl", { class: "werte" }, zeilen.map(([dt, testid, fest]) => el("div", {}, [el("dt", { text: dt }), el("dd", { "data-testid": testid, text: fest })]))),
        ...(extra || []),
        knopf(kaufTestid, kaufText, () => aktionen.kaufe(kaufArt), "knopf knopf-kauf")
      ]);

    const schalter = el("input", { type: "checkbox", id: "f-miner-schalter", "data-testid": "miner-schalter", role: "switch" });
    schalter.addEventListener("change", () => aktionen.schalteMiner(schalter.checked));

    const anlagen = el("div", { class: "anlagen", "data-bereich": "anlagen" }, [
      karte("anlagen", fl.name, [["Preis je kWp", null, euro(fl.preisJeKWpMilli) + " Demoguthaben"], ["Deine Anteile", "anteil-flaeche"]],
        "kaufen-flaeche", "1 kWp kaufen", "flaeche"),
      karte("akku", "Akku", [["Preis je kWh", null, euro(s.akku.preisJeKWhMilli) + " Demoguthaben"], ["Deine Kapazität", "anteil-akku"],
        ["Gespeichert", "akku-inhalt"], ["Frei nutzbar", "akku-frei"]], "kaufen-akku", "1 kWh kaufen", "akku"),
      karte("miner", mm.name, [["Preis je TH/s", null, euro(mm.preisJeTHsMilli) + " Demoguthaben"], ["Deine Leistung", "anteil-miner"],
        ["Bedarf bei voller Auslastung", "miner-bedarf"]], "kaufen-miner", "1 TH/s kaufen", "miner",
        [el("div", { class: "schalter" }, [schalter, el("label", { for: "f-miner-schalter", text: "Ab nächster Stunde an" })]),
          el("p", { class: "feld-hilfe", text: "Ein- und Ausschalten wirkt erst ab der nächsten Berechnungsstunde." })])
    ]);

    const gebuehrModus = el("select", { id: "f-gebuehr-modus", "data-testid": "gebuehr-modus" }, [
      el("option", { value: "exkl", text: "Preis ohne Gebühr" }), el("option", { value: "inkl", text: "Preis inklusive 1 % Gebühr" })]);
    gebuehrModus.addEventListener("change", () => {
      const inkl = gebuehrModus.value === "inkl";
      aktionen.setzeAutomatik({ verkauf: { inklGebuehr: inkl }, zukauf: { inklGebuehr: inkl } });
    });
    const verkaufAktiv = el("input", { type: "checkbox", id: "f-verkauf-aktiv", "data-testid": "verkauf-aktiv" });
    verkaufAktiv.addEventListener("change", () => aktionen.setzeAutomatik({ verkauf: { aktiv: verkaufAktiv.checked } }));
    const zukaufAktiv = el("input", { type: "checkbox", id: "f-zukauf-aktiv", "data-testid": "zukauf-aktiv" });
    zukaufAktiv.addEventListener("change", () => aktionen.setzeAutomatik({ zukauf: { aktiv: zukaufAktiv.checked } }));

    const preisFeld = (testid, label, hilfe, teil, schluessel) => eingabe(testid, label, hilfe, (input) => {
      const wert = leseTausendstel(input.value);
      if (wert === null) { aktionsHinweis = label + ": bitte einen Preis in € je kWh eingeben, zum Beispiel 0,200."; nachAktion(); return; }
      aktionen.setzeAutomatik({ [teil]: { [schluessel]: wert } });
    }, ZAHL_TAUSENDSTEL);

    const automatik = el("fieldset", { class: "automatik", "data-bereich": "verkauf" }, [
      el("legend", { text: "Automatik am Demo-Markt" }),
      el("div", { class: "felder" }, [
        el("div", { class: "feld schalter" }, [verkaufAktiv, el("label", { for: "f-verkauf-aktiv", text: "Überschuss automatisch verkaufen" })]),
        preisFeld("mindestpreis", "Mindestpreis Verkauf (€ je kWh)", "Überschuss wird nur an Gebote ab diesem Preis verkauft.", "verkauf", "mindestpreisMilliJeKWh"),
        eingabe("akkuschwelle", "Akkuschwelle (%)", "Verkauft wird erst, wenn der frei nutzbare Akkuplatz bis zu dieser Schwelle gefüllt ist.", (input) => {
          const p = Number(String(input.value).trim().replace(",", "."));
          if (!Number.isInteger(p) || p < 0 || p > 100) { aktionsHinweis = "Akkuschwelle: bitte eine ganze Zahl von 0 bis 100 eingeben."; nachAktion(); return; }
          aktionen.setzeAutomatik({ verkauf: { akkuSchwelleProzent: p } });
        }, { type: "number", step: "1", min: "0", max: "100", inputmode: "numeric" }),
        el("div", { class: "feld" }, [el("label", { for: "f-gebuehr-modus", text: "Preislimits gelten" }), gebuehrModus]),
        el("div", { class: "feld schalter" }, [zukaufAktiv, el("label", { for: "f-zukauf-aktiv", text: "Fehlenden Minerstrom automatisch zukaufen" })]),
        preisFeld("hoechstpreis", "Höchstpreis Zukauf (€ je kWh)", null, "zukauf", "hoechstpreisMilliJeKWh")
      ])
    ]);

    const seite = el("select", { id: "f-order-seite", "data-testid": "order-seite" }, [
      el("option", { value: "kauf", text: "Kaufen" }), el("option", { value: "verkauf", text: "Verkaufen" })]);
    const oPreis = el("input", Object.assign({ id: "f-order-preis", "data-testid": "order-preis", autocomplete: "off" }, ZAHL_TAUSENDSTEL));
    const oMenge = el("input", Object.assign({ id: "f-order-menge", "data-testid": "order-menge", autocomplete: "off" }, ZAHL_TAUSENDSTEL));
    const orderForm = el("form", { class: "orders", "data-bereich": "orders", novalidate: true }, [
      el("h3", { text: "Eigene Order am Demo-Markt" }),
      el("p", { class: "feld-hilfe", text: "Eine Kauforder reserviert Demoguthaben und Akkuplatz, eine Verkaufsorder reserviert gespeicherte Energie. Als Maker zahlst du keine Gebühr." }),
      el("div", { class: "felder" }, [
        el("div", { class: "feld" }, [el("label", { for: "f-order-seite", text: "Richtung" }), seite]),
        el("div", { class: "feld" }, [el("label", { for: "f-order-preis", text: "Preis (€ je kWh)" }), oPreis]),
        el("div", { class: "feld" }, [el("label", { for: "f-order-menge", text: "Menge (kWh)" }), oMenge])
      ]),
      el("button", { type: "submit", class: "knopf", "data-testid": "order-stellen", text: "Order stellen" })
    ]);
    orderForm.addEventListener("submit", (ev) => {
      ev.preventDefault();
      const p = leseTausendstel(oPreis.value); const m = leseTausendstel(oMenge.value);
      if (p === null || m === null || m === 0) { aktionsHinweis = "Order: bitte Preis in € je kWh und eine Menge in kWh größer 0 eingeben."; nachAktion(); return; }
      aktionen.stelleOrder({ seite: seite.value, preisMilliJeKWh: p, mengeWh: m });
    });

    c.append(kopf, anlagen, automatik, orderForm);
  }

  // ── Abrechnung, Steuerung, Orderbuch ──
  function baueAbrechnung(c) {
    const steuerung = el("div", { class: "steuerung" }, [
      el("div", { class: "stunde" }, [el("span", { class: "stunde-label", text: "Nächste Beispielstunde" }), el("span", { class: "stunde-zeit", "data-testid": "aktuelle-stunde" })]),
      el("div", { class: "knopfreihe" }, [
        knopf("simulieren", "Simulieren", aktionen.simulieren, "knopf knopf-haupt"),
        knopf("erneut-simulieren", "Erneut simulieren", aktionen.erneutSimulieren, "knopf knopf-ruhig"),
        knopf("naechste-stunde", "Zur nächsten Stunde", aktionen.naechsteStunde, "knopf knopf-ruhig")
      ]),
      el("p", { class: "steuer-hilfe", id: "steuer-hilfe" }),
      el("p", { class: "meldung", "data-testid": "ergebnis-meldung", "aria-live": "polite" })
    ]);

    // Abschnitt 7a, Punkt 5: erscheint, sobald im Kapitel bzw. im freien Modus eine Stunde simuliert ist.
    const weiter = el("div", { class: "weiter" }, [
      el("h3", { text: "Wie geht es weiter?" }),
      el("p", { class: "feld-hilfe weiter-text" }),
      el("div", { class: "knopfreihe" }, [
        knopf("weiterspielen", "Weiterspielen", aktionen.weiterspielen, "knopf knopf-ruhig"),
        knopf("echten-standort-ansehen", "Echten Standort ansehen", aktionen.echterStandort, "knopf knopf-ruhig")
      ])
    ]);

    const posten = (testid, label) => el("div", { class: "posten", "data-testid": testid }, [el("dt", { text: label }), el("dd")]);
    const liste = el("div", { "data-testid": "abrechnung", class: "abrechnung" }, [
      el("h2", { class: "abr-titel", text: "Abrechnung am Demo-Markt" }),
      el("div", { class: "bilanz", "aria-hidden": "true" }),
      el("dl", { class: "posten-liste" }, [
        posten("posten-verbrauch", "Verbrauch der Miner"),
        posten("posten-speicherung", "In den Akku gespeichert"),
        posten("posten-zukauf", "Zukauf am Demo-Markt"),
        posten("posten-verkauf", "Verkauf am Demo-Markt"),
        posten("posten-gebuehren", "Gebühren am Demo-Markt"),
        posten("posten-verfallen", "Verfallener Überschuss"),
        posten("posten-mining", "Mining-Gutschrift")
      ]),
      el("div", { class: "erklaerung-block", "data-bereich": "erklaerung" }, [
        el("h3", { text: "Warum (nicht) verkauft wurde" }),
        el("p", { "data-testid": "nicht-verkauft-grund", class: "grund" }),
        el("p", { class: "verkauf-warum" }),
        el("p", { "data-testid": "bedientes-gebot" }),
        el("p", { "data-testid": "gutschrift", class: "gutschrift" })
      ])
    ]);
    const leer = el("p", { class: "abr-leer", text: "Noch keine Stunde abgerechnet. Stell dein Portfolio zusammen und drück auf Simulieren." });

    const tabelle = el("table", { "data-testid": "orderbuch" }, mitAbstand([
      el("caption", { text: "Orderbuch am Demo-Markt" }),
      el("thead", {}, [el("tr", {}, mitAbstand(["Seite", "Preis", "Menge", "Von", "Status", "Aktion"].map((t) => el("th", { scope: "col", text: t }))))]),
      el("tbody")
    ]));
    const orderbuch = el("div", { class: "orderbuch", "data-bereich": "orderbuch" }, [el("div", { class: "tabellen-rahmen" }, [tabelle])]);

    c.append(steuerung, weiter, leer, liste, orderbuch);
  }

  function baueVorschau(c) {
    c.append(
      el("h2", { text: "Vorschau der kommenden Stunde" }),
      el("p", { class: "vorschau-stunde" }),
      el("dl", { class: "vorschau-werte", "data-testid": "vorschau" }, [
        el("div", { "data-testid": "vorschau-miningsatz", class: "vw" }, [
          el("dt", {}, ["Mining-Satz ", el("span", { class: "marke marke-fest", text: "feststehend" })]), el("dd")]),
        el("div", { "data-testid": "vorschau-deckung", class: "vw" }, [
          el("dt", {}, ["Stromdeckung der Miner ", el("span", { class: "marke marke-schaetz", text: "geschätzt" })]), el("dd")]),
        el("div", { class: "vw vorschau-solar" }, [
          el("dt", {}, ["Solarertrag ", el("span", { class: "marke marke-schaetz", text: "geschätzt" })]), el("dd")])
      ]),
      el("p", { class: "feld-hilfe", text: "Der Mining-Satz der kommenden Stunde steht fest. Wie viel Strom deine Miner bekommen, hängt vom Wetter ab und ist deshalb nur geschätzt." })
    );
  }

  // ── Anzeige aktualisieren ──
  // Mindestpreis, wie er im Vergleich wirkt (Abschnitt 4, P3): „inkl. Gebühr" heißt, nach 1 %
  // Gebühr soll mindestens dieser Preis übrig bleiben; das Gebot muss dann ceil(m × 100 / 99) erreichen.
  function mindestpreisText(automatik) {
    const m = automatik.verkauf.mindestpreisMilliJeKWh;
    if (!automatik.verkauf.inklGebuehr) return preis(m);
    return preis(m) + " nach Gebühr, also mindestens " + preis(Math.ceil(m * 100 / 99)) + " je Gebot";
  }

  const GRUND = {
    "kein-ueberschuss": () => "Kein Verkauf: Nach dem Verbrauch der Miner und dem Laden des Akkus blieb kein Solarstrom übrig.",
    "keine-gebote": () => "Kein Verkauf: Am Demo-Markt lag in dieser Stunde kein Kaufgebot vor.",
    "verkauf-inaktiv": () => "Kein Verkauf: Der automatische Verkauf ist ausgeschaltet, deshalb wurde der Überschuss nicht angeboten.",
    "akku-schwelle-nicht-erreicht": (a, e) => "Kein Verkauf: Der Akku hatte die Schwelle von " + prozent(e.automatik.verkauf.akkuSchwelleProzent) + " noch nicht erreicht, deshalb wurde der Überschuss gespeichert.",
    "gebot-unter-mindestpreis": (a, e) => "Kein Verkauf: Das höchste Gebot am Demo-Markt lag bei " + preis(a.hoechstesGebotMilliJeKWh) +
      " und damit unter deinem Mindestpreis von " + mindestpreisText(e.automatik) + "."
  };

  function stundeText(id) {
    const h = id && SM.szenarien.stunden[id];
    return h ? h.beginn + "–" + h.ende : "";
  }

  function aktualisiereMix() {
    const z = zustand; const s = SM.szenarien.standort;
    const fl = s.flaechen[0]; const mm = s.minerModelle[0];
    setzeText("guthaben", euro(z.guthabenMilli) + " Demoguthaben");
    setzeText("reserviert-guthaben", euro(z.reserviertGuthabenMilli) + " Demoguthaben");
    setzeText("anteil-flaeche", nf0.format(z.anteile.flaechen[fl.id] || 0) + " kWp");
    setzeText("anteil-akku", nf0.format(z.anteile.akkuKWh) + " kWh");
    setzeText("akku-inhalt", kwh(z.akku.inhaltWh) + (z.akku.reserviertEnergieWh ? ", davon " + kwh(z.akku.reserviertEnergieWh) + " für Orders reserviert" : ""));
    setzeText("akku-frei", kwh(Math.max(0, z.anteile.akkuKWh * 1000 - z.akku.inhaltWh - z.akku.reserviertPlatzWh)) +
      (z.akku.reserviertPlatzWh ? ", " + kwh(z.akku.reserviertPlatzWh) + " für Kauforders reserviert" : ""));
    const ths = z.anteile.miner[mm.id] || 0;
    setzeText("anteil-miner", nf0.format(ths) + " TH/s");
    setzeText("miner-bedarf", kwh(ths * mm.whJeTHsUndStunde) + " je Stunde");
    tid("miner-schalter").checked = !!(z.miner[mm.id] && z.miner[mm.id].geplantAn);

    const v = z.automatik.verkauf; const zk = z.automatik.zukauf;
    const fokus = document.activeElement;
    const setzeFeld = (testid, wert) => { const e = tid(testid); if (e !== fokus) e.value = wert; };
    setzeFeld("mindestpreis", zeigeTausendstel(v.mindestpreisMilliJeKWh));
    setzeFeld("akkuschwelle", String(v.akkuSchwelleProzent));
    setzeFeld("hoechstpreis", zeigeTausendstel(zk.hoechstpreisMilliJeKWh));
    tid("gebuehr-modus").value = v.inklGebuehr ? "inkl" : "exkl";
    tid("verkauf-aktiv").checked = !!v.aktiv;
    tid("zukauf-aktiv").checked = !!zk.aktiv;

    // Während eine simulierte Stunde offen ist, gehören Anteilskäufe nicht zu den Einstellungen,
    // die „Erneut simulieren" übernimmt (Abschnitt 7a); sie gehen erst nach „Zur nächsten Stunde".
    const gesperrt = simuliert();
    ["kaufen-flaeche", "kaufen-akku", "kaufen-miner"].forEach((t) => { tid(t).disabled = gesperrt; });
    const hinweis = document.getElementById("aktions-hinweis");
    hinweis.textContent = aktionsHinweis || (gesperrt ? "Anteile kaufen kannst du wieder, sobald du zur nächsten Stunde gehst." : "");
  }

  function aktualisiereAbrechnung() {
    const z = zustand;
    const offen = simuliert();
    setzeText("aktuelle-stunde", stundeText(offen ? ui.eingangszustand.stunde : z.stunde) || "keine weitere");
    tid("simulieren").disabled = offen || !z.stunde;
    tid("erneut-simulieren").disabled = !offen;
    tid("naechste-stunde").disabled = !offen;
    const hilfe = document.getElementById("steuer-hilfe");
    if (offen && geaendertSeitLauf)
      hilfe.textContent = "Einstellungen geändert. Mit „Erneut simulieren“ rechnest du dieselbe Stunde damit noch einmal.";
    else if (offen) hilfe.textContent = "Ändere Einstellungen und simuliere dieselbe Stunde erneut, oder übernimm das Ergebnis.";
    else if (!z.stunde) hilfe.textContent = "Für diesen Stand gibt es keine weitere Beispielstunde.";
    else hilfe.textContent = "";
    setzeText("ergebnis-meldung", ergebnis ? ergebnis.meldung : "");
    const weiter = container.abrechnung.querySelector(".weiter");
    weiter.hidden = !(offen || (z.historie && z.historie.length > 0));
    weiter.querySelector(".weiter-text").textContent = ui.modus === "tutorial"
      ? "Du hast in diesem Kapitel eine Stunde durchgespielt. Spiel mit deinem Demo-Stand frei weiter, oder sieh dir an, wie ein echter Standort aussieht. Dein Demo-Portfolio bleibt am Demo-Standort."
      : "Spiel weiter mit der nächsten Stunde, oder sieh dir an, wie ein echter Standort aussieht. Dein Demo-Portfolio bleibt dabei am Demo-Standort.";

    const a = ergebnis ? ergebnis.abrechnung : (z.historie && z.historie[z.historie.length - 1]) || null;
    const eingang = ergebnis ? ergebnis.eingang : null;
    container.abrechnung.querySelector(".abr-leer").hidden = !!a;
    tid("abrechnung").hidden = !a;
    if (a) {
      container.abrechnung.querySelector(".abr-titel").textContent = "Abrechnung " + a.beginn + "–" + a.ende + " am Demo-Markt";
      const wert = (testid, text) => { tid(testid).querySelector("dd").textContent = text; };
      wert("posten-verbrauch", kwh(a.verbrauchWh) + " von " + kwh(a.solarWh) + " Solarstrom");
      wert("posten-speicherung", kwh(a.gespeichertWh));
      wert("posten-zukauf", kwh(a.zugekauftWh) + " für " + euro(a.zukaufKostenMilli));
      wert("posten-verkauf", kwh(a.verkauftWh) + " für " + euro(a.verkaufErloesMilli));
      wert("posten-gebuehren", euro(a.gebuehrenMilli));
      wert("posten-verfallen", kwh(a.verfallenWh));
      wert("posten-mining", sats(a.miningSats) + " bei " + prozent(a.deckungProzent) + " Deckung, Satz " + sats(a.satsJeTHs) + " je TH/s");
      zeichneBilanz(a);

      const grund = tid("nicht-verkauft-grund");
      const text = a.nichtVerkauftGrund && GRUND[a.nichtVerkauftGrund];
      grund.hidden = !text;
      grund.textContent = text ? (eingang ? text(a, eingang) : text(a, z)) : "";
      const verkaeufe = (a.ausfuehrungen || []).filter((x) => x.seite === "verkauf");
      const warum = container.abrechnung.querySelector(".verkauf-warum");
      const gebot = tid("bedientes-gebot"); const gut = tid("gutschrift");
      warum.hidden = gebot.hidden = gut.hidden = !verkaeufe.length;
      if (verkaeufe.length) {
        warum.textContent = "Verkauft, weil das höchste Gebot von " + preis(a.hoechstesGebotMilliJeKWh) + " deinen Mindestpreis von " + mindestpreisText((eingang || z).automatik) + " erreicht hat.";
        gebot.textContent = "Bediente Gebote: " + verkaeufe.map((x) => kwh(x.mengeWh) + " zu " + preis(x.preisMilliJeKWh) + " (Order " + x.orderId + ")").join("; ") + ".";
        // Nur Taker-Verkäufe kosten Gebühr; gebuehrenMilli enthält auch Zukaufgebühren und taugt hier nicht.
        const verkaufGebuehr = verkaeufe.reduce((s, x) => s + x.gebuehrMilli, 0);
        gut.textContent = "Erlös " + euro(a.verkaufErloesMilli) + (verkaufGebuehr > 0 ? ", minus 1 % Taker-Gebühr " + euro(verkaufGebuehr) : "") + ": gutgeschrieben " + euro(a.gutschriftMilli) + " Demoguthaben.";
      }
      container.abrechnung.querySelector(".erklaerung-block").hidden = !text && !verkaeufe.length;
    }
    aktualisiereOrderbuch(a);
  }

  function zeichneBilanz(a) {
    const bilanz = container.abrechnung.querySelector(".bilanz");
    bilanz.textContent = "";
    const teile = [["verbrauch", a.verbrauchWh], ["speicher", a.gespeichertWh], ["verkauf", a.verkauftWh], ["verfallen", a.verfallenWh]];
    const summe = teile.reduce((s, t) => s + t[1], 0);
    teile.forEach(([art, wh]) => { if (wh > 0) bilanz.appendChild(el("span", { class: "b-" + art, style: "flex-grow:" + (wh / summe).toFixed(4) })); });
    bilanz.hidden = summe === 0;
  }

  function aktualisiereOrderbuch(a) {
    const stundeId = simuliert() ? ui.eingangszustand.stunde : zustand.stunde;
    const h = stundeId && SM.szenarien.stunden[stundeId];
    const fremd = h ? h.fremdOrders : [];
    const bedient = {};
    if (a && simuliert()) (a.ausfuehrungen || []).forEach((x) => { bedient[x.orderId] = (bedient[x.orderId] || 0) + x.mengeWh; });
    const zeilen = fremd.map((o) => Object.assign({}, o, { eigen: false, offenWh: o.mengeWh })).concat(zustand.orders);
    const rang = (o) => (o.seite === "kauf" ? 0 : 1);
    zeilen.sort((x, y) => rang(x) - rang(y) || (x.seite === "kauf" ? y.preisMilliJeKWh - x.preisMilliJeKWh : x.preisMilliJeKWh - y.preisMilliJeKWh) || x.zeit - y.zeit);
    const tbody = tid("orderbuch").querySelector("tbody");
    tbody.textContent = "";
    if (!zeilen.length) tbody.appendChild(el("tr", {}, [el("td", { colspan: "6", text: "Keine Orders in dieser Stunde." })]));
    zeilen.forEach((o) => {
      const status = bedient[o.id] ? "bedient: " + kwh(bedient[o.id]) : o.eigen ? "offen: " + kwh(o.offenWh) : "offen";
      const aktion = o.eigen
        ? knopf("order-storno-" + o.id, "Stornieren", () => aktionen.storniere(o.id), "knopf knopf-klein")
        : el("span");
      if (tbody.firstChild) tbody.appendChild(document.createTextNode(" "));
      tbody.appendChild(el("tr", { "data-testid": "order-zeile-" + o.id, class: bedient[o.id] ? "bedient" : null }, mitAbstand([
        el("td", { text: o.seite === "kauf" ? "Kauf" : "Verkauf" }),
        el("td", { text: preis(o.preisMilliJeKWh) }),
        el("td", { text: kwh(o.mengeWh) }),
        el("td", { text: o.eigen ? "Deine Order" : "Demo-Markt" }),
        el("td", { text: status }),
        el("td", {}, [aktion])
      ])));
    });
  }

  function aktualisiereVorschau() {
    const v = zustand.stunde ? E().vorschau(zustand) : null;
    const c = container.vorschau;
    c.querySelector(".vorschau-werte").hidden = !v;
    c.querySelector(".vorschau-stunde").textContent = v ? "Stunde " + stundeText(v.stunde) : "Keine weitere Beispielstunde in diesem Stand.";
    if (!v) return;
    tid("vorschau-miningsatz").querySelector("dd").textContent = sats(v.miningSatz.satsJeTHs) + " je voll versorgtem TH/s";
    tid("vorschau-deckung").querySelector("dd").textContent = "etwa " + prozent(v.deckung.prozent);
    c.querySelector(".vorschau-solar dd").textContent = "etwa " + kwh(v.solarWhGeschaetzt);
  }

  function hebeHervor() {
    const schwer = ui.modus === "tutorial" && ui.kapitel ? SM.tutorial.schwerpunkt(ui.kapitel) : [];
    document.querySelectorAll("[data-bereich]").forEach((b) => b.classList.toggle("schwerpunkt", schwer.includes(b.dataset.bereich)));
  }

  // ── Ansichten ──
  let letzteAnsicht = null;

  // Beim Wechsel der Ansicht wandert der Fokus an den Anfang der neuen Ansicht,
  // sonst landet er nach einem Klick auf einem versteckten Knopf.
  function fokusNachWechsel(a) {
    const vorher = letzteAnsicht;
    letzteAnsicht = a;
    if (vorher === null || vorher === a) return;
    const ziel = a === "mix" ? container.mix : container[a];
    if (!ziel) return;
    ziel.setAttribute("tabindex", "-1");
    ziel.focus();
  }

  function zeige() {
    const a = ui.ansicht;
    const spiel = a === "tutorial" || a === "mix";
    container.einstieg.hidden = a !== "einstieg";
    container.tutorial.hidden = a !== "tutorial";
    container.mix.hidden = !spiel;
    container.abrechnung.hidden = !spiel;
    container.vorschau.hidden = !spiel;
    container["standort-echt"].hidden = a !== "standort-echt";
    document.getElementById("main").dataset.ansicht = a;

    if (a === "standort-echt") {
      SM.standorte.renderEchterStandort(container["standort-echt"], {
        zustandEcht: SM.speicher ? SM.speicher.lade("echt") : null,
        demoZusammenfassung: {
          guthabenMilli: zustand ? zustand.guthabenMilli : 0,
          anteile: zustand ? zustand.anteile : null,
          satsGesamt: zustand ? zustand.satsGesamt : 0,
          offeneOrders: zustand ? zustand.orders.filter((o) => o.offenWh > 0).length : 0
        }
      });
      fokusNachWechsel(a);
      return;
    }
    fokusNachWechsel(a);
    if (!spiel || !zustand) return;
    if (aktualisiereTutorial) aktualisiereTutorial(zustand);
    aktualisiereMix();
    aktualisiereAbrechnung();
    aktualisiereVorschau();
    hebeHervor();
  }

  function start() {
    ["einstieg", "tutorial", "mix", "abrechnung", "vorschau", "standort-echt"].forEach((id) => { container[id] = document.getElementById(id); });
    baueEinstieg(container.einstieg);
    aktualisiereTutorial = SM.tutorial.baue(container.tutorial, aktionen);
    baueMix(container.mix);
    baueAbrechnung(container.abrechnung);
    baueVorschau(container.vorschau);

    // SM-3 meldet „Zurück zur Demo" als Ereignis auf document.
    document.addEventListener("sm:zurueck-zur-demo", aktionen.zurueckZurDemo);
    const marke = document.querySelector(".brand");
    if (marke) marke.addEventListener("click", (ev) => { ev.preventDefault(); ui.ansicht = "einstieg"; nachAktion(); });

    const gespeichert = SM.speicher ? SM.speicher.lade("demo") : null;
    const gespeichertUi = SM.speicher ? SM.speicher.ladeUi() : null;
    if (gespeichert && gespeichertUi && gespeichertUi.ansicht) {
      zustand = gespeichert;
      ui = leererUi(gespeichertUi);
      if (!Array.isArray(ui.orderAenderungen)) ui.orderAenderungen = [];
      // Eine offene, simulierte Stunde wird aus dem gesicherten Eingang neu gerechnet (deterministisch).
      if (ui.eingangszustand) {
        const einst = zustand;
        rechne(mitEinstellungen(ui.eingangszustand, einst));
      }
    }
    zeige();
  }

  SM.app = { start, aktionen };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})(window.SM);
