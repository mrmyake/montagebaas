import Link from "next/link";
import { supabaseAdmin } from "@/lib/supabase";
import type { LeadStatus, PlannerPlattegrondRow } from "@/lib/db.types";
import { apparaatIds, apparaatNamen, maakKeukenkaart, werkbladTekst } from "@/lib/ikea-planner/keukenkaart";
import type { PlattegrondData } from "@/lib/ikea-planner/plattegrond";
import { bewaarPlattegrond, ontbrekendePlattegronden } from "@/lib/ikea-planner/plattegrond-opslag";
import { Keukenkaart, Legenda, type KeukenkaartGegevens } from "./Keukenkaart";
import { vulOntbrekendeAan } from "./actions";

export const metadata = { title: "Keukens — Montagebaas admin" };
export const dynamic = "force-dynamic";
// Ook voor de server actions op deze pagina (aanvullen haalt meerdere projectbestanden op).
export const maxDuration = 60;

/** Statussen waarin je de keuken nog nodig hebt: offerte maken of de montage voorbereiden. */
const LOPEND: LeadStatus[] = ["nieuw", "contact_gelegd", "offerte_verstuurd", "wacht_op_klant", "gewonnen"];
const MAX_KAARTEN = 30;
/** Zoveel ontbrekende plattegronden haalt de pagina zelf op tijdens het laden (nieuwe leads uit /admin/offerte). */
const ZELF_OPHALEN = 3;
/** Het projectbestand telt als gewijzigd als het ruim na de gelezen versie is opgeslagen. */
const GEWIJZIGD_MARGE_MS = 2 * 60_000;

interface SnapshotRij {
  aanvraag_id: string;
  ontwerp_uuid: string;
  planner_url: string;
  project_naam: string | null;
  datum_opgeslagen: string | null;
  telling: Record<string, unknown> | null;
  bm: string | null;
}

interface LeadRij {
  id: string;
  naam: string;
  created_at: string;
  regio: string | null;
  lead_status: LeadStatus;
}

interface ArtikelRij {
  db_id: string;
  naam: string;
  omschrijving: string;
  maat: string | null;
}

type Db = ReturnType<typeof supabaseAdmin>;

/** De nieuwste plattegrond-rij per ontwerp. */
async function laadPlattegronden(db: Db, uuids: string[]): Promise<Map<string, PlannerPlattegrondRow>> {
  const uit = new Map<string, PlannerPlattegrondRow>();
  if (!uuids.length) return uit;
  const { data, error } = await db
    .from("planner_plattegronden")
    .select("*")
    .in("ontwerp_uuid", uuids)
    .order("opgehaald_op", { ascending: false })
    .returns<PlannerPlattegrondRow[]>();
  if (error) console.error("[keukens] plattegronden lezen mislukt:", error.message);
  for (const r of data ?? []) if (!uit.has(r.ontwerp_uuid)) uit.set(r.ontwerp_uuid, r);
  return uit;
}

export default async function AdminKeukensPage({
  searchParams,
}: {
  searchParams: Promise<{ toon?: string; aanvraag?: string }>;
}) {
  const { toon, aanvraag: aanvraagRuw } = await searchParams;
  const aanvraag = aanvraagRuw && /^[0-9a-f-]{36}$/i.test(aanvraagRuw) ? aanvraagRuw : undefined;
  const alles = toon === "alle";
  const db = supabaseAdmin();

  // 1. De laatst gelezen snapshot per aanvraag.
  let snapQuery = db
    .from("planner_snapshots")
    .select("aanvraag_id, ontwerp_uuid, planner_url, project_naam, datum_opgeslagen, telling, bm:project->>bmProjURL")
    .eq("status", "ok")
    .not("aanvraag_id", "is", null)
    .order("opgehaald_op", { ascending: false })
    .limit(2000);
  if (aanvraag) snapQuery = snapQuery.eq("aanvraag_id", aanvraag);
  const { data: snaps, error } = await snapQuery.returns<SnapshotRij[]>();
  const perAanvraag = new Map<string, SnapshotRij>();
  for (const s of snaps ?? []) if (!perAanvraag.has(s.aanvraag_id)) perAanvraag.set(s.aanvraag_id, s);

  // 2. De aanvragen erbij, nieuwste eerst.
  let leads: LeadRij[] = [];
  if (perAanvraag.size) {
    let q = db
      .from("aanvragen")
      .select("id, naam, created_at, regio, lead_status")
      .in("id", [...perAanvraag.keys()])
      .order("created_at", { ascending: false });
    if (!alles && !aanvraag) q = q.in("lead_status", LOPEND);
    leads = (await q.returns<LeadRij[]>()).data ?? [];
  }
  const totaal = leads.length;
  leads = leads.slice(0, MAX_KAARTEN);

  // 3. Plattegronden; wat nog nooit is opgehaald haalt de pagina voor een paar leads zelf op.
  const uuids = [...new Set(leads.map((l) => perAanvraag.get(l.id)!.ontwerp_uuid))];
  let plattegronden = await laadPlattegronden(db, uuids);
  const zonder = leads.map((l) => perAanvraag.get(l.id)!).filter((s) => !plattegronden.has(s.ontwerp_uuid));
  if (zonder.length) {
    for (const s of zonder.slice(0, ZELF_OPHALEN)) await bewaarPlattegrond(s.ontwerp_uuid, s.bm);
    plattegronden = await laadPlattegronden(db, uuids);
  }
  const nogOphalen = (await ontbrekendePlattegronden()).length;

  // 4. Omschrijvingen van de posities en namen van de apparaten uit de artikelcache.
  const data = new Map<string, PlattegrondData>();
  for (const [uuid, r] of plattegronden) if (r.status === "ok" && r.plattegrond) data.set(uuid, r.plattegrond as PlattegrondData);
  const ids = new Set<string>();
  for (const p of data.values()) {
    for (const k of p.kasten) if (k.dbId) ids.add(k.dbId);
    for (const id of apparaatIds(p)) ids.add(id);
  }
  const artikelen: Record<string, ArtikelRij> = {};
  if (ids.size) {
    const { data: rijen } = await db
      .from("ikea_artikelen")
      .select("db_id, naam, omschrijving, maat")
      .in("db_id", [...ids])
      .returns<ArtikelRij[]>();
    for (const a of rijen ?? []) artikelen[a.db_id] = a;
  }
  const omschrijvingen = Object.fromEntries(Object.values(artikelen).map((a) => [a.db_id, a.omschrijving]));

  const kaarten: KeukenkaartGegevens[] = leads.map((l) => {
    const s = perAanvraag.get(l.id)!;
    const rij = plattegronden.get(s.ontwerp_uuid);
    const p = data.get(s.ontwerp_uuid);
    const gewijzigd =
      rij?.bestand_gewijzigd_op && s.datum_opgeslagen &&
      Date.parse(rij.bestand_gewijzigd_op) - Date.parse(s.datum_opgeslagen) > GEWIJZIGD_MARGE_MS
        ? rij.bestand_gewijzigd_op
        : null;
    return {
      aanvraagId: l.id,
      naam: l.naam,
      aangevraagdOp: l.created_at,
      regio: l.regio,
      status: l.lead_status,
      ontwerpUuid: s.ontwerp_uuid,
      plannerUrl: s.planner_url,
      projectNaam: s.project_naam,
      telling: s.telling,
      kaart: p ? maakKeukenkaart(p, omschrijvingen) : null,
      geenKaart: p ? null : rij ? `ophalen mislukte (${rij.fout_detail ?? "onbekend"})` : "nog niet opgehaald",
      apparaten: p ? apparaatNamen(p, artikelen) : [],
      werkblad: p ? werkbladTekst(p) : null,
      gewijzigdNaTelling: gewijzigd,
    };
  });

  const tab = (actief: boolean) =>
    `rounded px-3 py-1.5 text-sm ${actief ? "bg-[var(--color-ink)] text-white" : "border border-[var(--color-line-strong)] text-[var(--color-ink-soft)]"}`;

  return (
    <div>
      <h1 className="mb-1 font-[family-name:var(--font-display)] text-xl font-semibold text-[var(--color-ink)]">Keukens</h1>
      <p className="mb-4 max-w-2xl text-sm text-[var(--color-muted)]">
        Aanvragen met een planner-link, getekend uit het projectbestand van IKEA. Getallen in de tekening zijn kastbreedtes in
        cm. Het cijfer in het rondje verwijst naar de rij eronder, gelezen van links naar rechts als je voor de kasten staat.
      </p>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {aanvraag ? (
          <Link href="/admin/keukens" className={tab(false)}>
            Alle lopende keukens
          </Link>
        ) : (
          <>
            <Link href="/admin/keukens" className={tab(!alles)}>
              Lopend
            </Link>
            <Link href="/admin/keukens?toon=alle" className={tab(alles)}>
              Alle
            </Link>
          </>
        )}
        {nogOphalen > 0 && (
          <form action={vulOntbrekendeAan} className="ml-auto">
            <button type="submit" className="rounded border border-[var(--color-line-strong)] px-3 py-1.5 text-sm text-[var(--color-ink)]">
              Tekeningen ophalen voor {nogOphalen} {nogOphalen === 1 ? "oudere aanvraag" : "oudere aanvragen"}
            </button>
          </form>
        )}
      </div>

      <div className="mb-6">
        <Legenda />
      </div>

      {error && <p className="text-red-600">Kon de ontwerpen niet laden: {error.message}</p>}
      {!error && kaarten.length === 0 && <p className="text-[var(--color-muted)]">Geen aanvragen met een gelezen planner-link.</p>}

      <div className="grid gap-5 lg:grid-cols-2">
        {kaarten.map((g) => (
          <Keukenkaart key={g.aanvraagId} g={g} />
        ))}
      </div>

      {totaal > kaarten.length && (
        <p className="mt-6 text-sm text-[var(--color-muted)]">
          De nieuwste {kaarten.length} van {totaal} getoond. Open een oudere keuken via de link in het leadoverzicht.
        </p>
      )}
    </div>
  );
}
