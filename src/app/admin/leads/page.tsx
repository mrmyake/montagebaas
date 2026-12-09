import Link from "next/link";
import { supabaseAdmin } from "@/lib/supabase";
import {
  LEAD_STATUSSEN,
  LEAD_BRONNEN,
  type AdsConversieUploadRow,
  type AdsUploadStatus,
  type LeadOverzichtRow,
  type LeadStatus,
  type LeadBron,
} from "@/lib/db.types";
import { LeadRowForm } from "./LeadRowForm";
import { LEAD_STATUS_LABELS as STATUS_LABELS } from "@/lib/lead-labels";

export const metadata = { title: "Leads — Montagebaas admin" };
// searchParams maakt deze pagina al dynamisch; expliciet voor de duidelijkheid
// en als bescherming tegen een toekomstige refactor die dat weghaalt.
export const dynamic = "force-dynamic";

// Statussen waarin een lead is afgehandeld — stilte hierop hoeft niet opgevolgd te worden.
const AFGEHANDELDE_STATUSSEN: LeadStatus[] = ["gewonnen", "uitgevoerd", "verloren", "geen_reactie", "niet_passend"];

const BRON_LABELS: Record<LeadBron, string> = {
  website: "Website",
  werkspot: "Werkspot",
  doorverwijzing: "Doorverwijzing",
  email: "E-mail",
  whatsapp: "WhatsApp",
  telefoon: "Telefoon",
  overig: "Overig",
};

function formatteerDatum(iso: string): string {
  return new Date(iso).toLocaleDateString("nl-NL", { day: "numeric", month: "short", year: "numeric" });
}

const ADS_STATUS_LABELS: Record<AdsUploadStatus, string> = {
  wachtend: "wacht",
  verstuurd: "verstuurd",
  fout: "fout",
  overgeslagen: "overgeslagen",
};

const ADS_ACTIE_LABELS = {
  aanvraag_ontvangen: "Aanvraag",
  offerte_verstuurd: "Offerte",
  opdracht_gewonnen: "Opdracht",
} as const;

/** Per aanvraag: uploadstatus per conversieactie, voor de kolom "Ads". */
function AdsCel({ uploads }: { uploads: AdsConversieUploadRow[] }) {
  if (uploads.length === 0) return <span className="text-[var(--color-muted)]">—</span>;
  return (
    <div className="flex flex-col gap-0.5 text-xs">
      {uploads.map((u) => (
        <span
          key={u.conversie_actie}
          title={[u.reden, u.verzonden_op ? `verzonden ${formatteerDatum(u.verzonden_op)}` : null]
            .filter(Boolean)
            .join(" · ") || undefined}
          className={
            u.status === "verstuurd"
              ? "text-green-700"
              : u.status === "fout"
                ? "font-semibold text-red-600"
                : "text-[var(--color-muted)]"
          }
        >
          {ADS_ACTIE_LABELS[u.conversie_actie]}: {ADS_STATUS_LABELS[u.status]}
        </span>
      ))}
    </div>
  );
}

function dagenStil(iso: string): number {
  return Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
}

export default async function AdminLeadsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; bron?: string }>;
}) {
  const { status, bron } = await searchParams;

  const db = supabaseAdmin();
  let query = db.from("lead_overzicht").select("*").order("created_at", { ascending: false });
  if (status) query = query.eq("lead_status", status);
  if (bron) query = query.eq("bron", bron);

  const { data, error } = await query.returns<LeadOverzichtRow[]>();

  // Uploadstatus richting Google Ads (0007). Aparte query, klein genoeg om
  // volledig op te halen; gegroepeerd per aanvraag voor de kolom "Ads".
  const uploadsPerAanvraag = new Map<string, AdsConversieUploadRow[]>();
  if (data && data.length > 0) {
    const { data: uploads } = await db
      .from("ads_conversie_uploads")
      .select("*")
      .in(
        "aanvraag_id",
        data.map((r) => r.id)
      )
      .order("conversie_actie")
      .returns<AdsConversieUploadRow[]>();
    for (const u of uploads ?? []) {
      const lijst = uploadsPerAanvraag.get(u.aanvraag_id) ?? [];
      lijst.push(u);
      uploadsPerAanvraag.set(u.aanvraag_id, lijst);
    }
  }

  return (
    <div>
      <h1 className="mb-4 font-[family-name:var(--font-display)] text-xl font-semibold text-[var(--color-ink)]">
        Leads
      </h1>

      <form method="get" className="mb-6 flex flex-wrap items-end gap-3">
        <label className="flex flex-col text-sm text-[var(--color-ink-soft)]">
          Status
          <select name="status" defaultValue={status ?? ""} className="mt-1 rounded border border-[var(--color-line-strong)] px-2 py-1">
            <option value="">Alle</option>
            {LEAD_STATUSSEN.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col text-sm text-[var(--color-ink-soft)]">
          Bron
          <select name="bron" defaultValue={bron ?? ""} className="mt-1 rounded border border-[var(--color-line-strong)] px-2 py-1">
            <option value="">Alle</option>
            {LEAD_BRONNEN.map((b) => (
              <option key={b} value={b}>
                {BRON_LABELS[b]}
              </option>
            ))}
          </select>
        </label>

        <button type="submit" className="rounded bg-[var(--color-ink)] px-3 py-1.5 text-sm text-white">
          Filteren
        </button>
        {(status || bron) && (
          <Link href="/admin/leads" className="text-sm text-[var(--color-muted)] underline">
            Wis filters
          </Link>
        )}
      </form>

      {error && <p className="text-red-600">Kon leads niet laden: {error.message}</p>}

      {!error && data && data.length === 0 && <p className="text-[var(--color-muted)]">Geen leads gevonden.</p>}

      {!error && data && data.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1000px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-[var(--color-line-strong)] text-left text-[var(--color-muted)]">
                <th className="py-2 pr-3">Naam</th>
                <th className="py-2 pr-3">Datum</th>
                <th className="py-2 pr-3">Bron</th>
                <th className="py-2 pr-3">Betaalde klik</th>
                <th className="py-2 pr-3">Campagne</th>
                <th className="py-2 pr-3">Stil sinds</th>
                <th className="py-2 pr-3">Ads</th>
                <th className="py-2 pr-3">Status / bedragen</th>
              </tr>
            </thead>
            <tbody>
              {data.map((row) => {
                const stil = dagenStil(row.lead_status_gewijzigd_op);
                const behoeftOpvolging = !AFGEHANDELDE_STATUSSEN.includes(row.lead_status);
                const gemarkeerd = behoeftOpvolging && stil > 7;
                return (
                  <tr key={row.id} className="border-b border-[var(--color-line)] align-top">
                    <td className="py-2 pr-3">
                      <div className="font-medium text-[var(--color-ink)]">{row.naam}</div>
                      <div className="text-xs text-[var(--color-muted)]">
                        {row.email} · {row.telefoon}
                      </div>
                      {row.planner_status === "ok" && (
                        <Link href={`/admin/keukens?aanvraag=${row.id}`} className="text-xs text-[var(--color-accent)] underline">
                          Keuken bekijken
                        </Link>
                      )}
                    </td>
                    <td className="py-2 pr-3 whitespace-nowrap">{formatteerDatum(row.created_at)}</td>
                    <td className="py-2 pr-3">{BRON_LABELS[row.bron]}</td>
                    <td className="py-2 pr-3">{row.betaalde_klik ? "Ja" : "Nee"}</td>
                    <td className="py-2 pr-3">{row.utm_campaign ?? "—"}</td>
                    <td className={`py-2 pr-3 whitespace-nowrap ${gemarkeerd ? "font-semibold text-[var(--color-accent)]" : ""}`}>
                      {stil} {stil === 1 ? "dag" : "dagen"}
                      {gemarkeerd && " ⚠"}
                    </td>
                    <td className="py-2 pr-3">
                      <AdsCel uploads={uploadsPerAanvraag.get(row.id) ?? []} />
                    </td>
                    <td className="py-2 pr-3">
                      <LeadRowForm
                        aanvraagId={row.id}
                        initieleStatus={row.lead_status}
                        initieelOfferteBedrag={row.offerte_bedrag}
                        initieelGefactureerdBedrag={row.gefactureerd_bedrag}
                        initieleWerkelijkeDagen={row.werkelijke_dagen}
                        initieleRedenVerloren={row.reden_verloren}
                        initieleNotitie={row.notitie}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
