"use strict";
// SM.speicher (Paket SM-3) — Persistenz je Standort über localStorage.
// Vertrag: docs/schnittstellen.md §4 (Zustand) und §6 (Speicher). Kein Aufruf wirft:
// defekter oder fremder Inhalt ergibt null, fehlendes oder gesperrtes localStorage
// (file://, privater Modus) einen stillen Rückfall.
(function (root, fabrik) {
  const mod = fabrik(root);
  if (typeof module === "object" && module.exports) module.exports = mod;
  else { root.SM = root.SM || {}; root.SM.speicher = mod; }
})(typeof self !== "undefined" ? self : this, function (root) {
  // v2 seit §7g (Geld in hc). Stände unter einem früheren Schlüssel werden nicht migriert,
  // sondern von verwirfAltenStand nach §7d entfernt.
  const SCHLUESSEL = { demo: "sm.demo.v2", echt: "sm.echt.v2" };
  const ALTE_SCHLUESSEL = { demo: ["sm.demo.v1"], echt: ["sm.echt.v1"] };
  const UI_SCHLUESSEL = "sm.ui.v1";
  const ANSICHTEN = ["einstieg", "mix", "standort-echt"];
  const MODI = ["frei", null];
  const TOUR_FERTIG = 9; // 8 Schritte (Vertrag §7c.4), danach der Abschluss

  // Schon der Zugriff auf localStorage kann werfen (SecurityError), daher bei jedem Aufruf neu und geschützt.
  function ablage() {
    try {
      const s = globalThis.localStorage;
      return s && typeof s.getItem === "function" ? s : null;
    } catch (_) { // INTENTIONAL-SLOP[E5]: Vertrag §6 „nie werfen“, gesperrter Speicher = kein Speicher · Ausbau wenn §6 Fehlermeldungen verlangt
      return null;
    }
  }

  function istObjekt(w) {
    return w !== null && typeof w === "object" && !Array.isArray(w);
  }

  const ganzNichtNegativ = (w) => Number.isInteger(w) && w >= 0;
  const alleWerte = (obj, pruefe) => istObjekt(obj) && Object.values(obj).every(pruefe);
  const istSchalter = (w) => typeof w === "boolean";

  // Eine Stunden-Id ist gültig, wenn der Katalog sie kennt; null heißt „keine weitere Beispielstunde“
  // (S1 im Kalt-Review SM-5). Im Browser liegt der Katalog in SM.szenarien (lädt vor speicher.js),
  // unter node wird er wie in engine.js geladen; fehlt er, wird nur der Typ geprüft.
  function gueltigeStunde(stunde) {
    if (stunde === null) return true;
    if (typeof stunde !== "string") return false;
    const katalog = typeof module === "object" && module.exports ? require("./szenarien.js") : root.SM && root.SM.szenarien;
    return !katalog || Object.hasOwn(katalog.stunden, stunde);
  }

  function gueltigeAutomatik(a) {
    const v = istObjekt(a) && a.verkauf;
    const k = istObjekt(a) && a.zukauf;
    return istObjekt(v) && istObjekt(k)
      && istSchalter(v.aktiv) && istSchalter(v.inklGebuehr)
      && ganzNichtNegativ(v.mindestpreisMilliJeKWh)
      && ganzNichtNegativ(v.akkuSchwelleProzent) && v.akkuSchwelleProzent <= 100
      && istSchalter(k.aktiv) && istSchalter(k.inklGebuehr)
      && ganzNichtNegativ(k.hoechstpreisMilliJeKWh);
  }

  function gueltigeOrder(o) {
    return istObjekt(o) && typeof o.id === "string" && (o.seite === "kauf" || o.seite === "verkauf")
      && ganzNichtNegativ(o.preisMilliJeKWh) && ganzNichtNegativ(o.mengeWh) && ganzNichtNegativ(o.offenWh);
  }

  // Prüft auch die verschachtelten Teile, die der Rechenkern liest (S5 im Kalt-Review SM-5):
  // ein beschädigter Stand ergibt null, statt die App später werfen zu lassen.
  function gueltigerZustand(z, standort) {
    return istObjekt(z)
      && z.version === 1
      && z.standort === standort
      && gueltigeStunde(z.stunde)
      && Number.isInteger(z.guthabenHc)
      && Number.isInteger(z.reserviertGuthabenHc)
      && Number.isInteger(z.msatsGesamt)
      && istObjekt(z.anteile)
      && alleWerte(z.anteile.flaechen, ganzNichtNegativ)
      && ganzNichtNegativ(z.anteile.akkuKWh)
      && alleWerte(z.anteile.miner, ganzNichtNegativ)
      && istObjekt(z.akku)
      && ganzNichtNegativ(z.akku.inhaltWh)
      && ganzNichtNegativ(z.akku.reserviertEnergieWh)
      && ganzNichtNegativ(z.akku.reserviertPlatzWh)
      && alleWerte(z.miner, (m) => istObjekt(m) && istSchalter(m.an) && istSchalter(m.geplantAn))
      && gueltigeAutomatik(z.automatik)
      && Array.isArray(z.orders) && z.orders.every(gueltigeOrder)
      && Array.isArray(z.historie);
  }

  // ui.tour = null (keine Tour) oder { aktiv, schritt } mit Schritt 1 … 8 oder dem Abschluss (§7c.3).
  function gueltigeTour(t) {
    return t === null || (istObjekt(t) && istSchalter(t.aktiv)
      && Number.isInteger(t.schritt) && t.schritt >= 1 && t.schritt <= TOUR_FERTIG);
  }

  function gueltigeUi(ui) {
    return istObjekt(ui)
      && ANSICHTEN.includes(ui.ansicht)
      && MODI.includes(ui.modus)
      && gueltigeTour(ui.tour)
      && (ui.eingangszustand === null || istObjekt(ui.eingangszustand));
  }

  function liesJson(schluessel) {
    const s = ablage();
    if (!s) return null;
    try {
      const roh = s.getItem(schluessel);
      return roh === null ? null : JSON.parse(roh);
    } catch (_) { // INTENTIONAL-SLOP[E5]: Vertrag §6 „defekter Inhalt → null (nie werfen)“ · Ausbau wenn §6 Fehlermeldungen verlangt
      return null;
    }
  }

  function schreibJson(schluessel, wert) {
    const s = ablage();
    if (!s) return false;
    try {
      s.setItem(schluessel, JSON.stringify(wert));
      return true;
    } catch (_) { // INTENTIONAL-SLOP[E5]: Kontingent/privater Modus, Rückmeldung über false statt Wurf (Vertrag §6) · Ausbau wenn §6 Fehlermeldungen verlangt
      return false;
    }
  }

  function lade(standort) {
    if (!Object.hasOwn(SCHLUESSEL, standort)) return null;
    const z = liesJson(SCHLUESSEL[standort]);
    return gueltigerZustand(z, standort) ? z : null;
  }

  // §7d: liegt ein Stand unter einem früheren Schlüssel (vor §7g, Geld noch in m€) oder unter dem
  // aktuellen ein Stand, den lade() nicht annimmt? Er wird gelöscht, keine Migration;
  // true heißt „die App soll es sagen“.
  function verwirfAltenStand(standort) {
    if (!Object.hasOwn(SCHLUESSEL, standort)) return false;
    const s = ablage();
    if (!s) return false;
    let verworfen = false;
    for (const schluessel of ALTE_SCHLUESSEL[standort].concat(SCHLUESSEL[standort])) {
      let roh = null;
      try { roh = s.getItem(schluessel); } catch (_) { roh = null; } // INTENTIONAL-SLOP[E5]: Vertrag §6 „nie werfen“ · Ausbau wenn §6 Fehlermeldungen verlangt
      if (roh === null || (schluessel === SCHLUESSEL[standort] && lade(standort) !== null)) continue;
      try { s.removeItem(schluessel); } catch (_) { continue; } // INTENTIONAL-SLOP[F1]: gesperrter Speicher, Vertrag §6 „nie werfen“ · Ausbau wenn §6 Fehlermeldungen verlangt
      verworfen = true;
    }
    return verworfen;
  }

  // Liefert true, wenn gespeichert wurde. Ein Zustand des anderen Standorts wird abgewiesen,
  // damit Demo- und echter Stand nie unter dem falschen Schlüssel landen (AC-20).
  function speichere(standort, zustand) {
    if (!Object.hasOwn(SCHLUESSEL, standort) || !gueltigerZustand(zustand, standort)) return false;
    return schreibJson(SCHLUESSEL[standort], zustand);
  }

  function loesche(standort) {
    const s = ablage();
    if (!s || !Object.hasOwn(SCHLUESSEL, standort)) return;
    try {
      s.removeItem(SCHLUESSEL[standort]);
    } catch (_) {
      // INTENTIONAL-SLOP[F1]: gesperrter Speicher, nichts zu löschen; Vertrag §6 „nie werfen“ · Ausbau wenn §6 Fehlermeldungen verlangt
    }
  }

  function ladeUi() {
    const ui = liesJson(UI_SCHLUESSEL);
    return gueltigeUi(ui) ? ui : null;
  }

  function speichereUi(ui) {
    return gueltigeUi(ui) ? schreibJson(UI_SCHLUESSEL, ui) : false;
  }

  return { lade, speichere, loesche, ladeUi, speichereUi, verwirfAltenStand };
});
