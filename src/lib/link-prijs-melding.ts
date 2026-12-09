/**
 * Teksten over de link-prijs in de klantmail, de ntfy-melding en de mail aan
 * Ilja. PUUR (geen DB, geen netwerk, geen @/-imports), zodat `npm test` ze kan
 * draaien.
 *
 * Eén bron van waarheid: wat de klant op de site zag (aanvragen.prijs_getoond_*,
 * gezet door /api/offerte-link). De mail noemt nooit een ander bedrag, en de
 * oude intake (geen v2-redesign) toont bij een link geen prijs, dus mailt er ook
 * geen.
 */
import { euro } from "./pricing.ts";
import { LINK_VAST_UITLEG, VOET_LINK_VAST } from "./intake/bon.ts";

/**
 * Uitkomst van het opzoeken van prijs_getoond_* voor een aanvraag.
 * null = geen v2-aanvraag (oude intake) of geen aanvraag-id.
 * band null = v2, maar de klant zag geen bedrag.
 * onbekend = de aanvraag kon niet gelezen worden (dan ook geen bedrag mailen).
 */
export type OpSiteGetoond = { band: { min: number; max: number } | null; onbekend?: boolean } | null;

/** Bedrag dat in een link-klantmail mag staan: alleen wat de klant op de nieuwe site zag. */
export function linkMailBedrag(g: OpSiteGetoond): { min: number; max: number } | null {
  return g?.band ?? null;
}

export type LinkKlantPrijs =
  | {
      soort: "vast";
      label: string;
      bedrag: string;
      voet: string;
      uitleg: string;
      belofte: string;
      onderwerp: string;
    }
  | { soort: "geen"; belofte: string };

/**
 * Het prijsdeel van de bevestigingsmail bij een link-aanvraag. Met een getoond
 * bedrag: dezelfde boodschap als de site (vaste prijs voor dit ontwerp; nieuwe
 * prijs bij een aangepast ontwerp of extra wensen). Zonder: de bestaande tekst.
 * Een link-prijs is altijd één bedrag (linkGetoond, soort "vast").
 */
export function linkKlantPrijs(g: OpSiteGetoond): LinkKlantPrijs {
  const b = linkMailBedrag(g);
  if (!b) {
    return { soort: "geen", belofte: "We nemen binnen 24 uur contact met je op voor je exacte vaste prijs op maat." };
  }
  return {
    soort: "vast",
    label: "Je vaste prijs voor dit ontwerp",
    bedrag: b.min === b.max ? euro(b.min) : `${euro(b.min)} – ${euro(b.max)}`,
    voet: VOET_LINK_VAST,
    uitleg: LINK_VAST_UITLEG,
    belofte: "We nemen binnen 24 uur contact met je op om de montage in te plannen.",
    onderwerp: "Ontwerp ontvangen — je vaste prijs voor dit ontwerp",
  };
}

/**
 * Regel voor Ilja (ntfy en eigenaarsmail): zag de klant een bedrag, en welk?
 * `marge` = de extra dagen uit prijsTonenBijLink, als die bekend zijn.
 */
export function klantZagRegel(g: OpSiteGetoond, marge?: { extraDagen: number; redenen: string[] }): string {
  if (g === null) return "Klant zag geen bedrag (oude intake).";
  if (g.onbekend) return "Onbekend of de klant een bedrag zag (aanvraag niet te lezen); klant kreeg mail zonder bedrag.";
  if (!g.band) return "Klant zag geen bedrag.";
  const bedrag = g.band.min === g.band.max ? euro(g.band.min) : `${euro(g.band.min)} – ${euro(g.band.max)}`;
  const m = !marge
    ? ""
    : marge.extraDagen
      ? ` (incl. +${marge.extraDagen} dag marge: ${marge.redenen.join(", ")})`
      : " (zonder marge)";
  return `Klant zag vaste prijs ${bedrag}${m}.`;
}
