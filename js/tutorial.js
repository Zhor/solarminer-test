"use strict";
// Paket SM-2 · Kapitelführung des Tutorials. Schnittstelle: docs/schnittstellen.md, Abschnitte 3, 4 und 8.
(function (root) {
  const SM = (root.SM = root.SM || {});

  const NUMMERN = [1, 2, 3];

  // Bereiche des Anlagenmix, die ein Kapitel hervorhebt. Alle Bereiche bleiben bedienbar;
  // die Hervorhebung lenkt nur den Blick.
  const SCHWERPUNKT = {
    1: ["anlagen", "miner", "mining"],
    2: ["verkauf", "orderbuch", "erklaerung"],
    3: ["orders", "akku", "orderbuch"]
  };

  function daten(n) {
    const t = SM.szenarien && SM.szenarien.tutorial;
    return (t && t["kapitel" + n]) || null;
  }

  function kapitel() {
    return NUMMERN.filter((n) => daten(n)).map((n) => ({
      nummer: n,
      titel: daten(n).titel,
      hinweise: daten(n).hinweise || []
    }));
  }

  // Startzustand eines Kapitels; der Tutorialfortschritt des bisherigen Stands bleibt erhalten.
  function starte(n, bisher) {
    const zustand = SM.engine.neuerZustand("kapitel" + n);
    const abgeschlossen = (bisher && bisher.tutorial && bisher.tutorial.abgeschlossen) || [];
    zustand.tutorial = { kapitel: n, abgeschlossen: abgeschlossen.slice() };
    return zustand;
  }

  function schliesseAb(zustand, n) {
    const t = zustand.tutorial || { kapitel: n, abgeschlossen: [] };
    if (t.abgeschlossen.includes(n)) return zustand;
    return Object.assign({}, zustand, {
      tutorial: { kapitel: t.kapitel, abgeschlossen: t.abgeschlossen.concat(n).sort() }
    });
  }

  function schwerpunkt(n) {
    return SCHWERPUNKT[n] || [];
  }

  function el(tag, attrs, kinder) {
    const e = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([k, v]) => {
      if (k === "text") e.textContent = v;
      else e.setAttribute(k, v);
    });
    (kinder || []).forEach((k) => e.appendChild(k));
    return e;
  }

  // Baut das Gerüst in #tutorial einmal auf. aktionen: { waehleKapitel(n), schliesseKapitelAb() }.
  // Rückgabe: aktualisiere(zustand) für spätere Änderungen. „Weiterspielen" und „Echten Standort
  // ansehen" stehen in der Abrechnung (app.js), weil sie auch im freien Modus erscheinen.
  function baue(container, aktionen) {
    container.textContent = "";
    const kopf = el("div", { class: "tut-kopf" }, [
      el("h2", { text: "Tutorial" }),
      el("p", { class: "erklaerung", text: "Drei kurze Kapitel. Jedes beginnt mit einem festen Demo-Stand, damit du eine Stunde mit anderen Einstellungen wiederholen und die Ergebnisse vergleichen kannst." })
    ]);
    const wahl = el("div", { class: "kapitelwahl", role: "group", "aria-label": "Kapitel wählen" });
    const knoepfe = {};
    kapitel().forEach((k) => {
      const b = el("button", { type: "button", class: "kapitel-knopf", "data-testid": "kapitel-" + k.nummer, "aria-pressed": "false" }, [
        el("span", { class: "kapitel-nr", text: "Kapitel " + k.nummer }),
        el("span", { class: "kapitel-titel", text: k.titel }),
        el("span", { class: "kapitel-status" })
      ]);
      b.addEventListener("click", () => aktionen.waehleKapitel(k.nummer));
      knoepfe[k.nummer] = b;
      wahl.appendChild(b);
    });

    const titel = el("h3", { class: "kapitel-aktiv-titel", id: "kapitel-aktiv-titel" });
    const liste = el("ol", { class: "hinweise" });
    const abschliessen = el("button", { type: "button", class: "knopf knopf-ruhig", text: "Kapitel abschließen" });
    abschliessen.addEventListener("click", () => aktionen.schliesseKapitelAb());
    const aktiv = el("div", { class: "kapitel-aktiv", "aria-labelledby": "kapitel-aktiv-titel" }, [titel, liste, abschliessen]);

    container.append(kopf, wahl, aktiv);

    return function aktualisiere(zustand) {
      const t = (zustand && zustand.tutorial) || { kapitel: null, abgeschlossen: [] };
      kapitel().forEach((k) => {
        const b = knoepfe[k.nummer];
        const istAktiv = t.kapitel === k.nummer;
        const fertig = t.abgeschlossen.includes(k.nummer);
        b.setAttribute("aria-pressed", String(istAktiv));
        b.querySelector(".kapitel-status").textContent = istAktiv ? "läuft" : fertig ? "abgeschlossen" : "offen";
      });
      const d = t.kapitel ? daten(t.kapitel) : null;
      aktiv.hidden = !d;
      if (d) {
        titel.textContent = "Kapitel " + t.kapitel + ": " + d.titel;
        liste.textContent = "";
        (d.hinweise || []).forEach((h) => liste.appendChild(el("li", { text: h })));
        abschliessen.disabled = t.abgeschlossen.includes(t.kapitel);
        abschliessen.textContent = abschliessen.disabled ? "Kapitel abgeschlossen" : "Kapitel abschließen";
      }
    };
  }

  SM.tutorial = { kapitel, starte, schliesseAb, schwerpunkt, baue };
})(typeof self !== "undefined" ? self : this);
