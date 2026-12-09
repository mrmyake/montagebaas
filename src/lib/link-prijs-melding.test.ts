// Klantmail en meldingen bij een link-aanvraag: alleen het bedrag dat de klant op de site zag. Draaien: `npm test`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { klantZagRegel, linkKlantPrijs, linkMailBedrag } from "./link-prijs-melding.ts";
import { LINK_VAST_UITLEG, VOET_LINK_VAST } from "./intake/bon.ts";
import { euro } from "./pricing.ts";

const VAST = { band: { min: 3395, max: 3395 } };

test("linkMailBedrag: oude intake (geen v2) krijgt nooit een bedrag", () => {
  assert.equal(linkMailBedrag(null), null);
});

test("linkMailBedrag: v2 zonder getoond bedrag, of niet te lezen, geen bedrag", () => {
  assert.equal(linkMailBedrag({ band: null }), null);
  assert.equal(linkMailBedrag({ band: null, onbekend: true }), null);
});

test("linkMailBedrag: v2 met getoond bedrag geeft precies dat bedrag", () => {
  assert.deepEqual(linkMailBedrag(VAST), { min: 3395, max: 3395 });
});

test("linkKlantPrijs: vaste prijs, zelfde boodschap als de site", () => {
  const p = linkKlantPrijs(VAST);
  assert.equal(p.soort, "vast");
  if (p.soort !== "vast") return;
  assert.equal(p.bedrag, euro(3395));
  assert.equal(p.label, "Je vaste prijs voor dit ontwerp");
  assert.equal(p.voet, VOET_LINK_VAST);
  assert.equal(p.uitleg, LINK_VAST_UITLEG);
  assert.match(p.uitleg, /extra wensen/);
  assert.match(p.uitleg, /nieuwe prijs/);
  // Geen tegenstrijdige teksten meer.
  const alles = [p.label, p.voet, p.uitleg, p.belofte, p.onderwerp].join("\n");
  assert.doesNotMatch(alles, /indicatie/i);
  assert.doesNotMatch(alles, /exacte vaste prijs/i);
  assert.doesNotMatch(alles, /prijs volgt/i);
});

test("linkKlantPrijs: zonder getoond bedrag blijft de bestaande tekst", () => {
  for (const g of [null, { band: null }, { band: null, onbekend: true }]) {
    const p = linkKlantPrijs(g);
    assert.equal(p.soort, "geen");
    assert.equal(p.belofte, "We nemen binnen 24 uur contact met je op voor je exacte vaste prijs op maat.");
  }
});

test("klantZagRegel: bedrag met en zonder marge", () => {
  assert.equal(klantZagRegel(VAST, { extraDagen: 1, redenen: ["eiland"] }), `Klant zag vaste prijs ${euro(3395)} (incl. +1 dag marge: eiland).`);
  assert.equal(klantZagRegel(VAST, { extraDagen: 0, redenen: [] }), `Klant zag vaste prijs ${euro(3395)} (zonder marge).`);
  assert.equal(klantZagRegel(VAST), `Klant zag vaste prijs ${euro(3395)}.`);
});

test("klantZagRegel: geen bedrag", () => {
  assert.equal(klantZagRegel(null), "Klant zag geen bedrag (oude intake).");
  assert.equal(klantZagRegel({ band: null }), "Klant zag geen bedrag.");
  assert.match(klantZagRegel({ band: null, onbekend: true }), /^Onbekend/);
});
