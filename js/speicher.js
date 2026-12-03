"use strict";
// SM.speicher (Paket SM-3) — Persistenz je Standort über localStorage.
// Vertrag: docs/schnittstellen.md §4 (Zustand) und §6 (Speicher). Kein Aufruf wirft:
// defekter oder fremder Inhalt ergibt null, fehlendes oder gesperrtes localStorage
// (file://, privater Modus) einen stillen Rückfall.
(function (root, fabrik) {
  const mod = fabrik(root);
  if (typeof module === "object" && module.exports) module.exports = mod;
  else { root.SM = root.SM || {}; root.SM.speicher = mod; }
})(typeof self !== "undefined" ? self : this, function () {
  const SCHLUESSEL = { demo: "sm.demo.v1", echt: "sm.echt.v1" };
  const UI_SCHLUESSEL = "sm.ui.v1";
  const ANSICHTEN = ["einstieg", "tutorial", "mix", "standort-echt"];
  const MODI = ["tutorial", "frei", null];
  const KAPITEL = [null, 1, 2, 3];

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

  function gueltigerZustand(z, standort) {
    return istObjekt(z)
      && z.version === 1
      && z.standort === standort
      && typeof z.stunde === "string"
      && Number.isInteger(z.guthabenMilli)
      && Number.isInteger(z.reserviertGuthabenMilli)
      && Number.isInteger(z.satsGesamt)
      && istObjekt(z.anteile)
      && istObjekt(z.akku)
      && istObjekt(z.miner)
      && istObjekt(z.automatik)
      && istObjekt(z.tutorial)
      && Array.isArray(z.orders)
      && Array.isArray(z.historie);
  }

  function gueltigeUi(ui) {
    return istObjekt(ui)
      && ANSICHTEN.includes(ui.ansicht)
      && MODI.includes(ui.modus)
      && KAPITEL.includes(ui.kapitel)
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

  return { lade, speichere, loesche, ladeUi, speichereUi };
});
