/**
 * Plattegrond ophalen en bewaren in `montagebaas.planner_plattegronden` (0021).
 * Best-effort: de keukenkaart is een hulpmiddel voor Ilja, dus hier gooit niets.
 * Een mislukte poging krijgt ook een rij (status 'fout'), zodat /admin/keukens
 * niet bij elke paginalading opnieuw bij IKEA aanklopt.
 */
import { supabaseAdmin } from "@/lib/supabase";
import type { PlannerPlattegrondInsert } from "@/lib/db.types";
import { haalProjectbestand } from "./client.ts";
import { naarPlannerFout } from "./fouten.ts";
import { leesPlattegrond } from "./plattegrond.ts";

/** Haalt het projectbestand op, leest de plattegrond en bewaart de uitkomst. True als er iets te tekenen is. */
export async function bewaarPlattegrond(uuid: string, bmProjUrl: unknown): Promise<boolean> {
  const rij: PlannerPlattegrondInsert = { ontwerp_uuid: uuid, status: "fout" };
  try {
    const { json, gewijzigdOp } = await haalProjectbestand(bmProjUrl);
    rij.bestand_gewijzigd_op = gewijzigdOp;
    const plattegrond = leesPlattegrond(json);
    if (plattegrond) {
      rij.status = "ok";
      rij.plattegrond = plattegrond;
    } else {
      rij.fout_detail = "geen kasten met maten in het projectbestand";
    }
  } catch (e) {
    const f = naarPlannerFout(e);
    rij.fout_detail = `${f.categorie}: ${f.message}`.slice(0, 500);
    console.warn(`[plattegrond] ${uuid}: ${rij.fout_detail}`);
  }
  try {
    const { error } = await supabaseAdmin().from("planner_plattegronden").insert(rij);
    if (error) console.error(`[plattegrond] opslaan mislukt (${uuid}):`, error.message);
  } catch (e) {
    console.error(`[plattegrond] opslaan mislukt (${uuid}):`, e);
  }
  return rij.status === "ok";
}

/**
 * Ontwerpen van aanvragen waarvoor nog nooit een plattegrond is opgehaald
 * (aanvragen van vóór 0021, en leads uit /admin/offerte). Nieuwste eerst.
 */
export async function ontbrekendePlattegronden(): Promise<{ uuid: string; url: string | null }[]> {
  const db = supabaseAdmin();
  const { data: snaps, error } = await db
    .from("planner_snapshots")
    .select("ontwerp_uuid, bm:project->>bmProjURL")
    .eq("status", "ok")
    .not("aanvraag_id", "is", null)
    .order("opgehaald_op", { ascending: false })
    .limit(2000)
    .returns<{ ontwerp_uuid: string; bm: string | null }[]>();
  if (error) {
    console.error("[plattegrond] snapshots lezen mislukt:", error.message);
    return [];
  }
  const { data: bestaand } = await db
    .from("planner_plattegronden")
    .select("ontwerp_uuid")
    .limit(5000)
    .returns<{ ontwerp_uuid: string }[]>();
  const heeft = new Set((bestaand ?? []).map((r) => r.ontwerp_uuid));

  const uit = new Map<string, string | null>();
  for (const s of snaps ?? []) {
    if (!heeft.has(s.ontwerp_uuid) && !uit.has(s.ontwerp_uuid)) uit.set(s.ontwerp_uuid, s.bm);
  }
  return [...uit].map(([uuid, url]) => ({ uuid, url }));
}

/** Vult hooguit `max` ontbrekende plattegronden aan, één voor één (geen burst naar S3). */
export async function vulPlattegrondenAan(max: number): Promise<{ gelukt: number; mislukt: number; over: number }> {
  const lijst = await ontbrekendePlattegronden();
  let gelukt = 0, mislukt = 0;
  for (const { uuid, url } of lijst.slice(0, max)) {
    if (await bewaarPlattegrond(uuid, url)) gelukt++;
    else mislukt++;
  }
  return { gelukt, mislukt, over: Math.max(0, lijst.length - max) };
}
