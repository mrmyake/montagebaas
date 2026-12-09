import type { LeadStatus } from "./db.types";

/** Leesbare namen van de leadstatussen, gedeeld door de admin-pagina's. */
export const LEAD_STATUS_LABELS: Record<LeadStatus, string> = {
  nieuw: "Nieuw",
  contact_gelegd: "Contact gelegd",
  offerte_verstuurd: "Offerte verstuurd",
  wacht_op_klant: "Wacht op klant",
  gewonnen: "Gewonnen",
  uitgevoerd: "Uitgevoerd",
  verloren: "Verloren",
  geen_reactie: "Geen reactie",
  niet_passend: "Niet passend",
};
