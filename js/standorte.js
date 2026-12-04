"use strict";
// SM.standorte (Paket SM-3) — Liste der Standorte und Übersicht des echten Standorts.
// Vertrag: docs/schnittstellen.md §7 und §9; GOAL AC-19 (keine erfundenen echten Preise oder
// Gebühren) und AC-20 (Demo-Portfolio bleibt am Demo-Standort, Verbleib sichtbar).
(function (root, fabrik) {
  const mod = fabrik(root);
  if (typeof module === "object" && module.exports) module.exports = mod;
  else { root.SM = root.SM || {}; root.SM.standorte = mod; }
})(typeof self !== "undefined" ? self : this, function (root) {
  const PREIS_OFFEN = "Preis noch nicht festgelegt";
  const ZAHL = new Intl.NumberFormat("de-DE");
  // Geld in hc (0,0001 €), immer vier Nachkommastellen (Vertrag §7g).
  const EURO = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR", minimumFractionDigits: 4, maximumFractionDigits: 4 });
  // Tausendstel-Sats mit drei Nachkommastellen (Vertrag §7c).
  const SATS = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 3, maximumFractionDigits: 3 });

  // Der Demo-Standort kommt aus SM.szenarien (Paket SM-1), wird aber erst beim Aufruf gelesen.
  function demoStandort() {
    const s = root && root.SM && root.SM.szenarien && root.SM.szenarien.standort;
    return {
      id: (s && s.id) || "demo-sonnenfeld",
      name: (s && s.name) || "Demo-Standort",
      art: "demo",
    };
  }

  function liste() {
    return [demoStandort(), { id: "echt", name: "Echter Standort", art: "echt" }];
  }

  function echterStandort() {
    return {
      id: "echt",
      name: "Echter Standort",
      ort: "Ort wird noch bekanntgegeben",
      anlagen: [
        { art: "flaeche", name: "Solarfläche", verfuegbar: true, preisHinweis: PREIS_OFFEN },
        { art: "akku", name: "Akku", verfuegbar: true, preisHinweis: PREIS_OFFEN },
        { art: "miner", name: "Miner-Modell", verfuegbar: true, preisHinweis: PREIS_OFFEN },
      ],
    };
  }

  function ganz(w) {
    return Number.isFinite(w) ? w : 0;
  }

  function summe(obj) {
    if (obj === null || typeof obj !== "object") return 0;
    return Object.values(obj).reduce((acc, w) => acc + ganz(w), 0);
  }

  // hc → €, exakt mit vier Nachkommastellen (docs/schnittstellen.md §7g).
  function euro(hc) {
    return EURO.format(ganz(hc) / 10000);
  }

  function anteileText(anteile) {
    const a = anteile || {};
    return `${ZAHL.format(summe(a.flaechen))} kWp Solar · ${ZAHL.format(ganz(a.akkuKWh))} kWh Akku · `
      + `${ZAHL.format(summe(a.miner))} TH/s Miner`;
  }

  function anzahlOrders(offene) {
    return Array.isArray(offene) ? offene.length : ganz(offene);
  }

  function anlagenHtml(anlagen) {
    return anlagen.map((a) => `
        <li class="se-anlage">
          <h4>${a.name}</h4>
          <p class="se-status">${a.verfuegbar ? "Verfügbar" : "Nicht verfügbar"}</p>
          <p class="se-preis">${a.preisHinweis}</p>
        </li>`).join("");
  }

  function portfolioHtml(zustandEcht) {
    const a = zustandEcht && zustandEcht.anteile;
    const gesamt = a ? summe(a.flaechen) + ganz(a.akkuKWh) + summe(a.miner) : 0;
    if (gesamt === 0) {
      return '<p class="se-leer" data-testid="echt-portfolio-leer">Noch keine Anteile an diesem Standort.</p>';
    }
    return `<p class="se-bestand">${anteileText(a)}</p>`;
  }

  function hinweisHtml(demo) {
    const zusammenfassung = demo ? `
        <dl class="se-demo-werte">
          <div><dt>Demoguthaben</dt><dd>${euro(demo.guthabenHc)}</dd></div>
          <div><dt>Demo-Anteile</dt><dd>${anteileText(demo.anteile)}</dd></div>
          <div><dt>Demo-Mining</dt><dd>${SATS.format(ganz(demo.msatsGesamt) / 1000)} Demo-Sats</dd></div>
          <div><dt>Offene Demo-Orders</dt><dd>${ZAHL.format(anzahlOrders(demo.offeneOrders))}</dd></div>
        </dl>` : "";
    return `
      <aside class="se-hinweis" role="note" aria-labelledby="se-hinweis-titel" data-testid="demo-verbleib-hinweis">
        <h3 id="se-hinweis-titel">Dein Demo-Portfolio bleibt am Demo-Standort</h3>
        <p>Demoguthaben, Anteile, Orders, Reservierungen und Automatiken gehören zum Demo-Standort
          und werden hierher nicht übertragen. Mit „Zurück zur Demo“ spielst du dort unverändert weiter.</p>${zusammenfassung}
        <button type="button" class="se-zurueck" data-testid="zurueck-zur-demo">Zurück zur Demo</button>
      </aside>`;
  }

  function renderEchterStandort(container, optionen) {
    const { zustandEcht = null, demoZusammenfassung = null } = optionen || {};
    const s = echterStandort();
    container.innerHTML = `
    <div class="se" data-testid="standort-echt">
      <header class="se-kopf">
        <p class="se-kicker">Vorschau · kein Demo-Markt</p>
        <h2>${s.name}</h2>
        <p class="se-ort">${s.ort}</p>
      </header>${hinweisHtml(demoZusammenfassung)}
      <section class="se-block" aria-labelledby="se-anlagen-titel">
        <h3 id="se-anlagen-titel">Verfügbare Anlagen</h3>
        <ul class="se-anlagen">${anlagenHtml(s.anlagen)}
        </ul>
      </section>
      <section class="se-block" aria-labelledby="se-portfolio-titel">
        <h3 id="se-portfolio-titel">Dein Portfolio an diesem Standort</h3>
        ${portfolioHtml(zustandEcht)}
      </section>
    </div>`;

    const knopf = container.querySelector('[data-testid="zurueck-zur-demo"]');
    const dokument = container.ownerDocument || root.document;
    if (knopf && dokument) {
      knopf.addEventListener("click", () => {
        dokument.dispatchEvent(new CustomEvent("sm:zurueck-zur-demo", { bubbles: true }));
      });
    }
  }

  return { liste, echterStandort, renderEchterStandort };
});
