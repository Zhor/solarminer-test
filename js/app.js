"use strict";
// Paket SM-2 · Oberfläche des Demo-Mockups. Schnittstelle: docs/schnittstellen.md (Abschnitte 4, 5, 8, 9).
window.SM = window.SM || {};

(function (SM) {
  const E = () => SM.engine;

  // ── Formatierung (Abschnitt 2: intern ganzzahlig, Anzeige deutsch) ──
  const nf3 = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
  const nfKWh = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 3 });
  const nf0 = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 });
  // Geld in hc (0,0001 €), Vertrag §7g.
  const euro = (hc) => E().format.euro(hc); // §7g: vier Nachkommastellen, eine Quelle
  const preis = (milliJeKWh) => nf3.format(milliJeKWh / 1000) + " €/kWh";
  const kwh = (wh) => nfKWh.format(wh / 1000) + " kWh";
  // Tausendstel-Sats mit drei Nachkommastellen (Vertrag §7c): 1171 → „1,171 Demo-Sats".
  const sats = (msats) => nf3.format(msats / 1000) + " Demo-Sats";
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
  // Live-Abrechnung (Vertrag §7b): `zustand` ist der Eingang der laufenden Stunde mit allen
  // aktuellen Einstellungen. Jede Änderung wirkt auf ihn; die Abrechnung der Stunde wird danach
  // sofort neu gerechnet. „Zur nächsten Stunde" macht das angezeigte Ergebnis zum neuen Eingang.
  let zustand = null;           // Demo-Stand (Abschnitt 4), Eingang der laufenden Stunde
  // ui.tour = { aktiv, schritt } (Vertrag §7c.3): Schritt 1 … 8 oder SM.tutorial.FERTIG (Abschluss).
  let ui = { ansicht: "einstieg", modus: null, tour: null, eingangszustand: null };
  let ergebnis = null;          // { zustand, abrechnung, meldung } = simuliereStunde(zustand)
  let aktionsHinweis = "";      // Rückmeldung zu Kauf, Order, Eingaben
  let speicherFehler = false;   // letzter Speicherversuch abgewiesen (S1 im Kalt-Review SM-5)

  function sichere() {
    if (!SM.speicher) return;
    const ok = zustand ? SM.speicher.speichere("demo", zustand) : true;
    const okUi = SM.speicher.speichereUi({ ansicht: ui.ansicht, modus: ui.modus, tour: ui.tour, eingangszustand: null });
    speicherFehler = !ok || !okUi;
  }

  // Ergebnis der laufenden Stunde aus ihrem Eingang; ohne weitere Beispielstunde gibt es keins.
  function rechneNeu() {
    ergebnis = zustand && zustand.stunde ? E().simuliereStunde(zustand) : null;
  }

  const T = () => SM.tutorial;
  const tourLaeuft = () => !!(ui.tour && ui.tour.aktiv);

  // Erfüllt der Nutzer den Schritt, geht die Tour von selbst weiter; weicht er ab, bleibt sie stehen (AC-28).
  function tourVorruecken() {
    if (!tourLaeuft() || !zustand) return;
    const n = T().naechsterSchritt(ui.tour.schritt, zustand, ergebnis);
    if (n !== ui.tour.schritt) ui.tour = { aktiv: true, schritt: n };
  }

  // ── Aktionen ──
  // ohneTour: „Zurück“ in der Tour soll nicht sofort wieder vorrücken.
  function nachAktion(ohneTour) { rechneNeu(); if (!ohneTour) tourVorruecken(); sichere(); zeige(); }

  function anwenden(r) {
    if (r && r.ok) { zustand = r.zustand; aktionsHinweis = ""; }
    else aktionsHinweis = (r && r.fehler) || "Diese Aktion ist gerade nicht möglich.";
    nachAktion();
    return !!(r && r.ok);
  }

  // Id des (einzigen) Anteils je Art am Demo-Standort; der Akku hat keine eigene Id.
  function anteilId(art) {
    const s = SM.szenarien.standort;
    return art === "flaeche" ? s.flaechen[0].id : art === "miner" ? s.minerModelle[0].id : "akku";
  }

  const leererUi = (ueber) => Object.assign({ ansicht: "einstieg", modus: null, tour: null, eingangszustand: null }, ueber);

  // Beide Einstiege führen in den freien Modus mit 2.000 € (AC-01); der erste zusätzlich mit Tour.
  function starteFrei(mitTour) {
    zustand = E().neuerZustand("frei");
    ui = leererUi({ ansicht: "mix", modus: "frei", tour: mitTour ? { aktiv: true, schritt: 1 } : null });
    aktionsHinweis = "";
    nachAktion();
  }

  const aktionen = {
    tourStarten() { starteFrei(true); },
    freiStarten() { starteFrei(false); },
    // „Weiter“ und „Zurück“ sind nur Hinweise: sie ändern nichts am Demo-Stand.
    tourWeiter() {
      if (!tourLaeuft() || ui.tour.schritt >= T().FERTIG) return;
      ui.tour = { aktiv: true, schritt: ui.tour.schritt + 1 };
      nachAktion(true);
      fokusAufTour();
    },
    tourZurueck() {
      if (!tourLaeuft() || ui.tour.schritt <= 1) return;
      ui.tour = { aktiv: true, schritt: ui.tour.schritt - 1 };
      nachAktion(true);
      fokusAufTour();
    },
    tourBeenden() {
      ui.tour = null;
      nachAktion(true);
      container.mix.setAttribute("tabindex", "-1");
      container.mix.focus();
    },
    weiterspielen() {
      // Der Stand bleibt; der Fokus springt zurück an den Anfang des Anlagenmix.
      nachAktion();
      container.mix.setAttribute("tabindex", "-1");
      container.mix.focus();
    },
    echterStandort() {
      ui.ansicht = "standort-echt";
      nachAktion();
    },
    zurueckZurDemo() {
      if (ui.ansicht !== "standort-echt") return;
      ui.ansicht = "mix";
      nachAktion();
    },
    // Kauf und Reduzieren ändern den Eingang der laufenden Stunde und sind jederzeit erlaubt (§7b.2).
    kaufe(art) { anwenden(E().kaufeAnteil(zustand, art, anteilId(art), 1)); },
    reduziere(art) { anwenden(E().reduziereAnteil(zustand, art, anteilId(art), 1)); },
    schalteMiner(an) { anwenden(E().schalteMiner(zustand, SM.szenarien.standort.minerModelle[0].id, an)); },
    setzeAutomatik(teil) { anwenden(E().setzeAutomatik(zustand, teil)); },
    stelleOrder(order) { anwenden(E().stelleOrder(zustand, order)); },
    storniere(id) { anwenden(E().storniere(zustand, id)); },
    // §7b.3: das angezeigte Ergebnis wird zum Eingang der nächsten Stunde. Der Rechenkern hat dabei
    // geplantAn schon zu an gemacht (Abschnitt 7a, Punkt 4).
    naechsteStunde() {
      if (!ergebnis) return;
      zustand = ergebnis.zustand;
      aktionsHinweis = "";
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

  // ── Einstieg ──
  function baueEinstieg(c) {
    c.append(
      el("div", { class: "einstieg-buehne" }, [
        el("p", { class: "einstieg-ort", text: "Demo-Standort Sonnenfeld" }),
        el("h1", { text: "Sonne rein, Sats raus, Stunde für Stunde." }),
        el("p", { class: "einstieg-text", text: "Stell dir aus Solarfläche, Akku und Miner ein kleines Portfolio zusammen und sieh in jeder Beispielstunde, wohin dein Strom geht. Alles mit Demoguthaben am Demo-Markt, ohne echtes Geld." }),
        el("div", { class: "knopfreihe" }, [
          knopf("einstieg-tour", "Tour starten", aktionen.tourStarten, "knopf knopf-hell"),
          knopf("einstieg-frei", "Ohne Tour starten", aktionen.freiStarten, "knopf knopf-rand")
        ]),
        // §7d: nur sichtbar, wenn beim Start ein alter, nicht mehr lesbarer Stand verworfen wurde.
        el("p", { class: "hinweis-zurueckgesetzt", role: "status", id: "hinweis-stand-zurueckgesetzt", hidden: "" })
      ]),
      el("ul", { class: "einstieg-fakten" }, [
        el("li", {}, [el("strong", { text: euro(SM.szenarien.start.frei.guthabenHc) + " Demoguthaben" }), " zum Start im freien Modus"]),
        el("li", {}, [el("strong", { text: "Beispielstunden" }), ", die bei gleichen Einstellungen gleich ausgehen"]),
        el("li", {}, [el("strong", { text: "Geführte Tour" }), " in 8 Schritten: selbst minen, Überschuss verkaufen, günstig einkaufen"])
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
      el("dl", { class: "konto", "data-bereich": "konto" }, [
        el("div", {}, [el("dt", { text: "Frei verfügbar" }), el("dd", { "data-testid": "guthaben" })]),
        el("div", {}, [el("dt", { text: "Für Orders reserviert" }), el("dd", { "data-testid": "reserviert-guthaben" })])
      ]),
      el("p", { class: "aktions-hinweis", role: "status", id: "aktions-hinweis" })
    ]);

    // Sichtbar je Knopf verschieden; die Design-Probe ordnet ihre Zeilen über den sichtbaren Text zu.
    const REDUZIERE_TEXT = { flaeche: "− 1 kWp", akku: "− 1 kWh", miner: "− 1 TH/s" };
    const KAUF_TEXT = { flaeche: "1 kWp Solar kaufen", akku: "1 kWh Akku kaufen", miner: "1 TH/s Miner kaufen" };
    // Der zugängliche Name BEGINNT mit dem sichtbaren Text (Vertrag §7e, WCAG 2.5.3) und nennt die Anlage,
    // damit die drei Knöpfe unterscheidbar sind (2.4.6, 4.1.2).
    const REDUZIERE_LABEL = { flaeche: "− 1 kWp Solar reduzieren", akku: "− 1 kWh Akku reduzieren", miner: "− 1 TH/s Miner reduzieren" };
    const KAUF_LABEL = { flaeche: "1 kWp Solar kaufen", akku: "1 kWh Akku kaufen", miner: "1 TH/s Miner kaufen" };
    // zeilen: [Beschriftung, testid] für Werte, die sich ändern, oder [Beschriftung, null, fester Text].
    const karte = (bereich, titel, zeilen, kaufTestid, kaufArt, extra) =>
      el("article", { class: "anlage", "data-bereich": bereich }, [
        el("h3", { text: titel }),
        el("dl", { class: "werte" }, zeilen.map(([dt, testid, fest]) => el("div", {}, [el("dt", { text: dt }), el("dd", { "data-testid": testid, text: fest })]))),
        ...(extra || []),
        el("div", { class: "anteil-knoepfe" }, [
          el("button", { type: "button", class: "knopf knopf-kauf", "data-testid": kaufTestid,
            "aria-label": KAUF_LABEL[kaufArt], text: KAUF_TEXT[kaufArt] }),
          el("button", { type: "button", class: "knopf knopf-ruhig knopf-reduziere", "data-testid": "reduziere-" + kaufArt,
            "aria-label": REDUZIERE_LABEL[kaufArt], text: REDUZIERE_TEXT[kaufArt] })
        ])
      ]);

    const schalter = el("input", { type: "checkbox", id: "f-miner-schalter", "data-testid": "miner-schalter", role: "switch" });
    schalter.addEventListener("change", () => aktionen.schalteMiner(schalter.checked));

    const anlagen = el("div", { class: "anlagen" }, [
      karte("solar", fl.name, [["Preis je kWp", null, euro(fl.preisJeKWpHc) + " Demoguthaben"], ["Deine Anteile", "anteil-flaeche"]],
        "kaufen-flaeche", "flaeche"),
      karte("akku", "Akku", [["Preis je kWh", null, euro(s.akku.preisJeKWhHc) + " Demoguthaben"], ["Deine Kapazität", "anteil-akku"],
        ["Gespeichert", "akku-inhalt"], ["Frei nutzbar", "akku-frei"]], "kaufen-akku", "akku"),
      karte("miner", mm.name, [["Preis je TH/s", null, euro(mm.preisJeTHsHc) + " Demoguthaben"], ["Deine Leistung", "anteil-miner"],
        ["Bedarf bei voller Auslastung", "miner-bedarf"]], "kaufen-miner", "miner",
        [el("div", { class: "schalter" }, [schalter, el("label", { for: "f-miner-schalter", text: "Ab nächster Stunde an" })]),
          el("p", { class: "feld-hilfe", text: "Ein- und Ausschalten wirkt erst ab der nächsten Berechnungsstunde." }),
          el("p", { class: "feld-hilfe miner-wert", "data-testid": "miner-wert-je-kwh" })])
    ]);
    anlagen.querySelectorAll(".knopf-reduziere").forEach((b) => {
      b.addEventListener("click", () => aktionen.reduziere(b.dataset.testid.replace("reduziere-", "")));
    });
    anlagen.querySelectorAll(".knopf-kauf").forEach((b) => {
      b.addEventListener("click", () => aktionen.kaufe(b.dataset.testid.replace("kaufen-", "")));
    });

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

    // Neben dem Höchstpreis steht, was ein voll versorgter Miner je kWh bringt (AC-27).
    const hoechstpreisFeld = preisFeld("hoechstpreis", "Höchstpreis Zukauf (€ je kWh)", null, "zukauf", "hoechstpreisMilliJeKWh");
    hoechstpreisFeld.appendChild(el("p", { class: "feld-hilfe miner-wert", "data-testid": "miner-wert-je-kwh" }));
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
        hoechstpreisFeld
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
    const steuerung = el("div", { class: "steuerung", "data-bereich": "steuerung" }, [
      el("div", { class: "stunde" }, [el("span", { class: "stunde-label", text: "Laufende Beispielstunde" }), el("span", { class: "stunde-zeit", "data-testid": "aktuelle-stunde" })]),
      el("div", { class: "knopfreihe" }, [
        knopf("naechste-stunde", "Zur nächsten Stunde", aktionen.naechsteStunde, "knopf knopf-haupt")
      ]),
      el("p", { class: "steuer-hilfe", id: "steuer-hilfe" }),
      el("p", { class: "meldung", "data-testid": "ergebnis-meldung", "aria-live": "polite" })
    ]);

    // §7b.4: die Abrechnung der ersten Stunde ist sofort sichtbar, also erscheint dies ab Kapitelstart.
    const weiter = el("div", { class: "weiter", "data-bereich": "weiter" }, [
      el("h3", { text: "Wie geht es weiter?" }),
      el("p", { class: "feld-hilfe weiter-text" }),
      el("div", { class: "knopfreihe" }, [
        knopf("weiterspielen", "Weiterspielen", aktionen.weiterspielen, "knopf knopf-ruhig"),
        knopf("echten-standort-ansehen", "Echten Standort ansehen", aktionen.echterStandort, "knopf knopf-ruhig")
      ])
    ]);

    const posten = (testid, label, bereich) => el("div", { class: "posten", "data-testid": testid, "data-bereich": bereich }, [el("dt", { text: label }), el("dd")]);
    const liste = el("div", { "data-testid": "abrechnung", class: "abrechnung", "data-bereich": "abrechnung" }, [
      el("h2", { class: "abr-titel", text: "Abrechnung am Demo-Markt" }),
      el("div", { class: "bilanz", "aria-hidden": "true" }),
      el("dl", { class: "posten-liste" }, [
        posten("posten-verbrauch", "Verbrauch der Miner"),
        posten("posten-speicherung", "In den Akku gespeichert"),
        posten("posten-zukauf", "Zukauf am Demo-Markt"),
        posten("posten-verkauf", "Verkauf am Demo-Markt"),
        posten("posten-gebuehren", "Gebühren am Demo-Markt"),
        posten("posten-verfallen", "Verfallener Überschuss"),
        posten("posten-mining", "Mining-Gutschrift", "mining"),
        // AC-14: was eine kWh im Miner bringt, neben dem, was sie am Demo-Markt bringt.
        posten("posten-mining-wert", "Mining-Ertrag je kWh")
      ]),
      el("div", { class: "erklaerung-block", "data-bereich": "erklaerung" }, [
        el("h3", { text: "Warum (nicht) verkauft wurde" }),
        el("p", { "data-testid": "nicht-verkauft-grund", class: "grund" }),
        el("p", { class: "verkauf-warum" }),
        el("p", { "data-testid": "bedientes-gebot" }),
        el("p", { "data-testid": "gutschrift", class: "gutschrift" })
      ])
    ]);
    const leer = el("p", { class: "abr-leer", text: "Für diesen Stand gibt es keine weitere Beispielstunde." });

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
    setzeText("guthaben", euro(z.guthabenHc) + " Demoguthaben");
    setzeText("reserviert-guthaben", euro(z.reserviertGuthabenHc) + " Demoguthaben");
    setzeText("anteil-flaeche", nf0.format(z.anteile.flaechen[fl.id] || 0) + " kWp");
    setzeText("anteil-akku", nf0.format(z.anteile.akkuKWh) + " kWh");
    setzeText("akku-inhalt", kwh(z.akku.inhaltWh) + (z.akku.reserviertEnergieWh ? ", davon " + kwh(z.akku.reserviertEnergieWh) + " für Orders reserviert" : ""));
    setzeText("akku-frei", kwh(Math.max(0, z.anteile.akkuKWh * 1000 - z.akku.inhaltWh - z.akku.reserviertPlatzWh)) +
      (z.akku.reserviertPlatzWh ? ", " + kwh(z.akku.reserviertPlatzWh) + " für Kauforders reserviert" : ""));
    const ths = z.anteile.miner[mm.id] || 0;
    setzeText("anteil-miner", nf0.format(ths) + " TH/s");
    setzeText("miner-bedarf", kwh(ths * mm.whJeTHsUndStunde) + " je Stunde");
    // Bei Bestand 0 wirkt der Schalter nicht: deaktiviert, behält aber seinen Wert (§5, Entscheid G zu B2).
    tid("miner-schalter").checked = !!(z.miner[mm.id] && z.miner[mm.id].geplantAn);
    tid("miner-schalter").disabled = !(ths > 0);

    const v = z.automatik.verkauf; const zk = z.automatik.zukauf;
    const fokus = document.activeElement;
    const setzeFeld = (testid, wert) => { const e = tid(testid); if (e !== fokus) e.value = wert; };
    setzeFeld("mindestpreis", zeigeTausendstel(v.mindestpreisMilliJeKWh));
    setzeFeld("akkuschwelle", String(v.akkuSchwelleProzent));
    setzeFeld("hoechstpreis", zeigeTausendstel(zk.hoechstpreisMilliJeKWh));
    tid("gebuehr-modus").value = v.inklGebuehr ? "inkl" : "exkl";
    tid("verkauf-aktiv").checked = !!v.aktiv;
    tid("zukauf-aktiv").checked = !!zk.aktiv;

    // „− 1" nur mit Bestand; der Akku nicht unter Inhalt und reservierten Platz (AC-26).
    const akkuNachReduzieren = (z.anteile.akkuKWh - 1) * 1000;
    tid("reduziere-flaeche").disabled = !(z.anteile.flaechen[fl.id] > 0);
    tid("reduziere-miner").disabled = !(ths > 0);
    tid("reduziere-akku").disabled = z.anteile.akkuKWh < 1 || akkuNachReduzieren < z.akku.inhaltWh + z.akku.reserviertPlatzWh;
    zeigeMinerWert(z.stunde);
    const hinweis = document.getElementById("aktions-hinweis");
    hinweis.textContent = speicherFehler
      ? "Dein Stand wurde nicht gespeichert und geht beim Neuladen verloren."
      : aktionsHinweis;
  }

  // AC-27: Ertrag eines voll versorgten Miners je kWh in der angezeigten Stunde, mit Demo-Kurs.
  function zeigeMinerWert(stundeId) {
    const mm = SM.szenarien.standort.minerModelle[0];
    const text = stundeId
      ? "Ein voll versorgter Miner bringt diese Stunde ≈ " + preis(E().minerWertMilliJeKWh(stundeId, mm.id)) +
        " (Demo-Kurs " + nf0.format(SM.szenarien.demoKursEuroJeBTC) + " €/BTC, Stand 03.12.2026) – Zukauf lohnt sich bis zu diesem Preis."
      : "";
    document.querySelectorAll('[data-testid="miner-wert-je-kwh"]').forEach((p) => { p.textContent = text; p.hidden = !text; });
  }

  function aktualisiereAbrechnung() {
    const z = zustand;
    setzeText("aktuelle-stunde", stundeText(z.stunde) || "keine weitere");
    tid("naechste-stunde").disabled = !ergebnis;
    document.getElementById("steuer-hilfe").textContent = ergebnis
      ? "Die Abrechnung rechnet bei jeder Änderung sofort neu. „Zur nächsten Stunde“ übernimmt das Ergebnis."
      : "Für diesen Stand gibt es keine weitere Beispielstunde.";
    setzeText("ergebnis-meldung", ergebnis ? ergebnis.meldung : "");
    const weiter = container.abrechnung.querySelector(".weiter");
    weiter.hidden = false;
    weiter.querySelector(".weiter-text").textContent =
      "Spiel weiter mit der nächsten Stunde, oder sieh dir an, wie ein echter Standort aussieht. Dein Demo-Portfolio bleibt dabei am Demo-Standort.";

    // Ohne weitere Beispielstunde bleibt die zuletzt übernommene Abrechnung stehen.
    const a = ergebnis ? ergebnis.abrechnung : (z.historie && z.historie[z.historie.length - 1]) || null;
    container.abrechnung.querySelector(".abr-leer").hidden = !!a;
    tid("abrechnung").hidden = !a;
    if (a) {
      container.abrechnung.querySelector(".abr-titel").textContent = "Abrechnung " + a.beginn + "–" + a.ende + " am Demo-Markt";
      const wert = (testid, text) => { tid(testid).querySelector("dd").textContent = text; };
      wert("posten-verbrauch", kwh(a.verbrauchWh) + " von " + kwh(a.solarWh) + " Solarstrom");
      wert("posten-speicherung", kwh(a.gespeichertWh));
      wert("posten-zukauf", kwh(a.zugekauftWh) + " für " + euro(a.zukaufKostenHc));
      wert("posten-verkauf", kwh(a.verkauftWh) + " für " + euro(a.verkaufErloesHc));
      wert("posten-gebuehren", euro(a.gebuehrenHc));
      wert("posten-verfallen", kwh(a.verfallenWh));
      wert("posten-mining", sats(a.miningMsats) + " bei " + prozent(a.deckungProzent) + " Deckung, Satz " + sats(a.msatsJeTHs) + " je TH/s");
      const mm = SM.szenarien.standort.minerModelle[0];
      wert("posten-mining-wert", "≈ " + preis(E().minerWertMilliJeKWh(a.stunde, mm.id)) + " (Demo-Kurs), Strompreis am Demo-Markt: " +
        (a.hoechstesGebotMilliJeKWh ? preis(a.hoechstesGebotMilliJeKWh) + " (höchstes Gebot)" : "kein Gebot in dieser Stunde"));
      zeichneBilanz(a);

      const grund = tid("nicht-verkauft-grund");
      const text = a.nichtVerkauftGrund && GRUND[a.nichtVerkauftGrund];
      grund.hidden = !text;
      grund.textContent = text ? text(a, z) : "";
      const verkaeufe = (a.ausfuehrungen || []).filter((x) => x.seite === "verkauf");
      const warum = container.abrechnung.querySelector(".verkauf-warum");
      const gebot = tid("bedientes-gebot"); const gut = tid("gutschrift");
      warum.hidden = gebot.hidden = gut.hidden = !verkaeufe.length;
      if (verkaeufe.length) {
        warum.textContent = "Verkauft, weil das höchste Gebot von " + preis(a.hoechstesGebotMilliJeKWh) + " deinen Mindestpreis von " + mindestpreisText(z.automatik) + " erreicht hat.";
        gebot.textContent = "Bediente Gebote: " + verkaeufe.map((x) => kwh(x.mengeWh) + " zu " + preis(x.preisMilliJeKWh) + " (Order " + x.orderId + ")").join("; ") + ".";
        // Nur Taker-Verkäufe kosten Gebühr; gebuehrenHc enthält auch Zukaufgebühren und taugt hier nicht.
        const verkaufGebuehr = verkaeufe.reduce((s, x) => s + x.gebuehrHc, 0);
        gut.textContent = "Erlös " + euro(a.verkaufErloesHc) + (verkaufGebuehr > 0 ? ", minus 1 % Taker-Gebühr " + euro(verkaufGebuehr) : "") + ": gutgeschrieben " + euro(a.gutschriftHc) + " Demoguthaben.";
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
    const h = zustand.stunde && SM.szenarien.stunden[zustand.stunde];
    const fremd = h ? h.fremdOrders : [];
    const bedient = {};
    if (ergebnis) (ergebnis.abrechnung.ausfuehrungen || []).forEach((x) => { bedient[x.orderId] = (bedient[x.orderId] || 0) + x.mengeWh; });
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
    // Die kommende Stunde beginnt mit dem Ergebnis der laufenden; dort ist geplantAn schon an
    // (S4 im Kalt-Review SM-5: vorher zeigte die Vorschau die alte Schaltung).
    const v = ergebnis && ergebnis.zustand.stunde ? E().vorschau(ergebnis.zustand) : null;
    const c = container.vorschau;
    c.querySelector(".vorschau-werte").hidden = !v;
    c.querySelector(".vorschau-stunde").textContent = v ? "Stunde " + stundeText(v.stunde) : "Keine weitere Beispielstunde in diesem Stand.";
    if (!v) return;
    tid("vorschau-miningsatz").querySelector("dd").textContent = sats(v.miningSatz.msatsJeTHs) + " je voll versorgtem TH/s";
    tid("vorschau-deckung").querySelector("dd").textContent = "etwa " + prozent(v.deckung.prozent);
    c.querySelector(".vorschau-solar dd").textContent = "etwa " + kwh(v.solarWhGeschaetzt);
  }

  // ── Geführte Tour (Vertrag §7c.3, AC-28) ──
  // Ein Hinweiskasten steht direkt vor dem hervorgehobenen Bereich. Hervorhebung und Ausgrauen sind
  // nur optisch: alles bleibt bedienbar und fokussierbar.
  function baueTourKasten() {
    return el("aside", { class: "tour-kasten", "data-testid": "tour-kasten", "aria-labelledby": "tour-titel", hidden: true }, [
      el("p", { class: "tour-schritt", "data-testid": "tour-schritt" }),
      el("h3", { class: "tour-titel", id: "tour-titel", tabindex: "-1" }),
      el("p", { class: "tour-text", "aria-live": "polite" }),
      el("div", { class: "knopfreihe" }, [
        knopf("tour-zurueck", "Zurück", () => aktionen.tourZurueck(), "knopf knopf-ruhig knopf-klein"),
        knopf("tour-weiter", "Weiter", () => aktionen.tourWeiter(), "knopf knopf-klein"),
        knopf("tour-beenden", "Tour beenden", () => aktionen.tourBeenden(), "knopf knopf-ruhig knopf-klein")
      ])
    ]);
  }

  function fokusAufTour() {
    const titel = document.getElementById("tour-titel");
    if (titel && !container.tour.hidden) titel.focus();
  }

  // Oberste Bereiche (nicht in einem anderen Bereich): sie werden ausgegraut, wenn die Tour woanders ist.
  const obersteBereiche = () => Array.from(document.querySelectorAll("[data-bereich]"))
    .filter((b) => !b.parentElement.closest("[data-bereich]"));

  function zeigeTour() {
    document.querySelectorAll("[data-tour-bereich]").forEach((e) => e.removeAttribute("data-tour-bereich"));
    document.querySelectorAll("[data-tour-ziel]").forEach((e) => e.removeAttribute("data-tour-ziel"));
    document.querySelectorAll(".tour-gedimmt").forEach((e) => e.classList.remove("tour-gedimmt"));
    const kasten = container.tour;
    kasten.hidden = !tourLaeuft();
    if (kasten.hidden) return;

    const n = ui.tour.schritt;
    const fertig = n >= T().FERTIG;
    const s = fertig ? null : T().schritte[n - 1];
    const bereichName = fertig ? "orderbuch" : s.bereich;
    const bereich = document.querySelector('[data-bereich="' + bereichName + '"]');
    kasten.querySelector(".tour-schritt").textContent = fertig ? "Tour abgeschlossen" : "Schritt " + n + " von " + T().schritte.length;
    kasten.querySelector(".tour-titel").textContent = fertig ? "Geschafft" : s.titel;
    kasten.querySelector(".tour-text").textContent = fertig ? T().abschlussText(zustand, ergebnis) : T().textVon(s, zustand, ergebnis);
    tid("tour-zurueck").disabled = n <= 1;
    tid("tour-weiter").hidden = fertig;
    tid("tour-beenden").textContent = fertig ? "Tour schließen" : "Tour beenden";
    if (!bereich) return;

    bereich.setAttribute("data-tour-bereich", bereichName);
    if (!fertig) {
      const ziel = tid(T().zielVon(s, zustand));
      if (ziel) ziel.setAttribute("data-tour-ziel", "");
      obersteBereiche().forEach((b) => { if (b !== bereich && !b.contains(bereich)) b.classList.add("tour-gedimmt"); });
    }
    // Der Kasten steht vor dem obersten Block der Spalte, der den Bereich enthält (nicht mitten im Raster).
    let anker = bereich;
    while (anker.parentElement && anker.parentElement.tagName !== "SECTION") anker = anker.parentElement;
    if (kasten.nextElementSibling !== anker) {
      const fokusDrin = kasten.contains(document.activeElement);
      anker.parentElement.insertBefore(kasten, anker);
      if (fokusDrin) fokusAufTour();
    }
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
    const spiel = a === "mix";
    container.einstieg.hidden = a !== "einstieg";
    container.mix.hidden = !spiel;
    container.abrechnung.hidden = !spiel;
    container.vorschau.hidden = !spiel;
    container["standort-echt"].hidden = a !== "standort-echt";
    document.getElementById("main").dataset.ansicht = a;

    if (a === "standort-echt") {
      SM.standorte.renderEchterStandort(container["standort-echt"], {
        zustandEcht: SM.speicher ? SM.speicher.lade("echt") : null,
        demoZusammenfassung: {
          guthabenHc: zustand ? zustand.guthabenHc : 0,
          anteile: zustand ? zustand.anteile : null,
          msatsGesamt: zustand ? zustand.msatsGesamt : 0,
          offeneOrders: zustand ? zustand.orders.filter((o) => o.offenWh > 0).length : 0
        }
      });
      fokusNachWechsel(a);
      return;
    }
    fokusNachWechsel(a);
    if (!spiel || !zustand) return;
    aktualisiereMix();
    aktualisiereAbrechnung();
    aktualisiereVorschau();
    zeigeTour();
  }

  function start() {
    ["einstieg", "mix", "abrechnung", "vorschau", "standort-echt"].forEach((id) => { container[id] = document.getElementById(id); });
    baueEinstieg(container.einstieg);
    baueMix(container.mix);
    baueAbrechnung(container.abrechnung);
    baueVorschau(container.vorschau);
    container.vorschau.setAttribute("data-bereich", "vorschau");
    container.tour = baueTourKasten();
    container.mix.prepend(container.tour);

    // SM-3 meldet „Zurück zur Demo" als Ereignis auf document.
    document.addEventListener("sm:zurueck-zur-demo", aktionen.zurueckZurDemo);
    const marke = document.querySelector(".brand");
    if (marke) marke.addEventListener("click", (ev) => { ev.preventDefault(); ui.ansicht = "einstieg"; nachAktion(); });

    // §7d/§7g.5: alte Stände (demo UND echt) werden verworfen, aber nicht still; ein gemeinsamer Hinweis
    // (einmalig, die Schlüssel sind danach leer). Beide Aufrufe laufen immer, kein Kurzschluss mit ||.
    const verworfen = SM.speicher ? ["demo", "echt"].map((s) => SM.speicher.verwirfAltenStand(s)) : [];
    if (verworfen.includes(true)) {
      const hinweis = document.getElementById("hinweis-stand-zurueckgesetzt");
      hinweis.textContent = "Dein gespeicherter Stand stammt aus einer älteren Version und wurde zurückgesetzt.";
      hinweis.setAttribute("data-testid", "hinweis-stand-zurueckgesetzt");
      hinweis.hidden = false;
    }
    const gespeichert = SM.speicher ? SM.speicher.lade("demo") : null;
    const gespeichertUi = SM.speicher ? SM.speicher.ladeUi() : null;
    if (gespeichert && gespeichertUi && gespeichertUi.ansicht) {
      zustand = gespeichert;
      // Der Eingang trägt alle Einstellungen; die Abrechnung entsteht daraus deterministisch neu.
      ui = leererUi({ ansicht: gespeichertUi.ansicht, modus: gespeichertUi.modus, tour: gespeichertUi.tour });
    }
    rechneNeu();
    zeige();
  }

  SM.app = { start, aktionen };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})(window.SM);
