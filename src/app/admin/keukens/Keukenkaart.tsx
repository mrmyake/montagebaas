import type { CSSProperties } from "react";
import type { LeadStatus } from "@/lib/db.types";
import { LEAD_STATUS_LABELS } from "@/lib/lead-labels";
import { cm, type Keukenkaart as Kaart, type Rij, type RijItem, type Vorm } from "@/lib/ikea-planner/keukenkaart";
import { haalPlattegrondOpnieuw } from "./actions";

/**
 * Eén keuken in /admin/keukens: bovenaanzicht, de kastrijen als regel, apparaten
 * en de telling van de offerteketen. Servercomponent; alle rekenwerk zit in
 * src/lib/ikea-planner/keukenkaart.ts.
 */

// Kleuren van de tekening. Vast (geen thema): de admin is alleen licht.
const K = {
  inkt: "#15171a",
  grijs: "#5b6168",
  papier: "#eef0ec",
  onder: "#e6f2f0",
  hoog: "#8cc5bd",
  boven: "#c2410c",
  werkblad: "#f3e4c4",
  werkbladRand: "#c9a55a",
  obstakel: "#c9cfc9",
  merk: "#0f7b6c",
  punt: "#a8620a",
};

const VLAK: Record<Extract<Vorm, { t: "vlak" }>["k"], CSSProperties> = {
  werkblad: { fill: K.werkblad, stroke: K.werkbladRand, strokeWidth: 14 },
  obstakel: { fill: K.obstakel },
  onder: { fill: K.onder, stroke: K.inkt, strokeWidth: 14, strokeLinejoin: "round" },
  hoog: { fill: K.hoog, stroke: K.inkt, strokeWidth: 14, strokeLinejoin: "round" },
  passtuk: { fill: K.obstakel, stroke: K.inkt, strokeWidth: 8 },
  boven: { fill: "none", stroke: K.boven, strokeWidth: 18, strokeDasharray: "60 44" },
  kap: { fill: "none", stroke: K.boven, strokeWidth: 18, strokeDasharray: "60 44" },
  spoelbak: { fill: "none", stroke: K.inkt, strokeWidth: 12, strokeLinejoin: "round", opacity: 0.6 },
  opening: { fill: K.papier },
  punt: {},
};

const LIJN: Record<Extract<Vorm, { t: "lijn" }>["k"], CSSProperties> = {
  voorkant: { stroke: K.inkt, strokeWidth: 44 },
  muur: { stroke: K.inkt, strokeLinecap: "square" },
  "muur-laag": { stroke: K.grijs, strokeDasharray: "120 90" },
  raam: { stroke: K.inkt, strokeWidth: 12 },
  deur: { stroke: K.inkt, strokeWidth: 16 },
  schaal: { stroke: K.grijs, strokeWidth: 14 },
};

const ROND: Record<Extract<Vorm, { t: "rond" }>["k"], CSSProperties> = {
  symbool: { fill: "none", stroke: K.inkt, strokeWidth: 12, opacity: 0.6 },
  kraan: { fill: K.inkt, opacity: 0.6 },
  punt: { fill: K.punt },
  nummer: { fill: K.merk },
};

const TEKST: Record<Extract<Vorm, { t: "tekst" }>["k"], CSSProperties> = {
  maat: { fill: K.inkt, stroke: "#fff", strokeWidth: 26, strokeOpacity: 0.55, paintOrder: "stroke" },
  "maat-boven": { fill: K.boven, stroke: K.papier, strokeWidth: 26, strokeOpacity: 0.9, paintOrder: "stroke" },
  nummer: { fill: "#fff" },
  schaal: { fill: K.grijs },
};

function Tekening({ kaart, titel }: { kaart: Kaart; titel: string }) {
  return (
    <svg
      viewBox={kaart.viewBox.join(" ")}
      role="img"
      aria-label={titel}
      className="block h-auto max-h-[70vh] w-full"
      style={{ fontFamily: "var(--font-mono), ui-monospace, monospace", fontWeight: 600 }}
    >
      {kaart.vormen.map((v, i) => {
        if (v.t === "vlak") return <polygon key={i} points={v.p.map((q) => q.join(",")).join(" ")} style={VLAK[v.k]} />;
        if (v.t === "lijn") {
          return (
            <line key={i} x1={v.a[0]} y1={v.a[1]} x2={v.b[0]} y2={v.b[1]} style={{ ...LIJN[v.k], ...(v.dikte ? { strokeWidth: v.dikte } : {}) }} />
          );
        }
        if (v.t === "rond") return <circle key={i} cx={v.c[0]} cy={v.c[1]} r={v.r} style={ROND[v.k]} />;
        return (
          <text key={i} x={v.c[0]} y={v.c[1]} fontSize={v.grootte} textAnchor="middle" dominantBaseline="central" style={TEKST[v.k]}>
            {v.s}
          </text>
        );
      })}
    </svg>
  );
}

function meter(items: RijItem[]): string {
  return `${(items.reduce((n, i) => n + i.breedte, 0) / 1000).toFixed(2).replace(".", ",")} m`;
}

function Reeks({ items }: { items: RijItem[] }) {
  return (
    <div className="mt-1 flex flex-wrap gap-1 text-[13px]">
      {items.map((it, i) => (
        <span key={i} className="contents">
          {it.ruimteErvoor > 0 && (
            <span className="rounded border border-dashed border-[var(--color-line-strong)] px-1.5 py-0.5 text-[var(--color-muted)]">
              ruimte {cm(it.ruimteErvoor)}
            </span>
          )}
          {it.soort === "passtuk" ? (
            <span className="rounded border border-dashed border-[var(--color-line-strong)] px-1.5 py-0.5 text-[var(--color-muted)]">
              passtuk {cm(it.breedte)}
            </span>
          ) : (
            <span className="rounded px-1.5 py-0.5" style={{ background: it.soort === "hoog" ? K.hoog : K.onder }}>
              <b className="font-mono font-semibold">{cm(it.breedte)}</b>
              {[it.soort === "hoog" ? "hoog" : null, ...it.kenmerken].filter(Boolean).map((k) => ` ${k}`)}
            </span>
          )}
        </span>
      ))}
    </div>
  );
}

function Rijen({ rijen }: { rijen: Rij[] }) {
  const kop = "flex items-center gap-2 text-[13px] font-semibold text-[var(--color-ink)]";
  const nummer = "inline-grid h-5 w-5 place-items-center rounded-full font-mono text-xs";
  return (
    <div className="flex flex-col gap-2.5">
      {rijen.map((r) => (
        <div key={r.nr} className="flex flex-col gap-2.5">
          {r.laag.length > 0 && (
            <div>
              <div className={kop}>
                <span className={`${nummer} text-white`} style={{ background: K.merk }}>
                  {r.nr}
                </span>
                Onder en hoog
                <span className="ml-auto font-mono font-medium text-[var(--color-muted)]">{meter(r.laag)}</span>
              </div>
              <Reeks items={r.laag} />
            </div>
          )}
          {r.boven.length > 0 && (
            <div>
              <div className={kop}>
                <span className={`${nummer} border border-dashed`} style={{ borderColor: K.boven, color: K.boven }}>
                  {r.nr}
                </span>
                Boven
                <span className="ml-auto font-mono font-medium text-[var(--color-muted)]">{meter(r.boven)}</span>
              </div>
              <Reeks items={r.boven} />
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

export interface KeukenkaartGegevens {
  aanvraagId: string;
  naam: string;
  aangevraagdOp: string; // ISO
  regio: string | null;
  status: LeadStatus;
  ontwerpUuid: string;
  plannerUrl: string;
  projectNaam: string | null;
  /** Telling van de offerteketen (planner_snapshots.telling), al gevalideerd op vorm. */
  telling: Record<string, unknown> | null;
  kaart: Kaart | null;
  /** Waarom er geen tekening is (alleen als `kaart` null is). */
  geenKaart: string | null;
  apparaten: string[];
  werkblad: string | null;
  /** Het projectbestand is na de telling nog opgeslagen: tekening en telling kunnen verschillen. */
  gewijzigdNaTelling: string | null;
}

const getal = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const komma = (n: number) => String(n).replace(".", ",");
const datum = (iso: string) => new Date(iso).toLocaleDateString("nl-NL", { day: "numeric", month: "short", timeZone: "Europe/Amsterdam" });

export function Keukenkaart({ g }: { g: KeukenkaartGegevens }) {
  const t = g.telling ?? {};
  const chips: [number, string, string][] = [
    [getal(t.onderkasten), "onderkast", "onderkasten"],
    [getal(t.bovenkasten), "bovenkast", "bovenkasten"],
    [getal(t.hoge_kasten), "hoge kast", "hoge kasten"],
    [getal(t.lade_elementen), "lade", "lades"],
    [getal(t.zijwanden), "zijwand", "zijwanden"],
  ];
  const vertrouwen = typeof t.vertrouwen === "string" ? t.vertrouwen : null;
  const aannames = (Array.isArray(t.aannames) ? t.aannames : []).filter(
    (a): a is string => typeof a === "string" && !a.startsWith("Bron:")
  );
  const overig = [
    getal(t.spatwand_meter) ? `spatwand ${komma(getal(t.spatwand_meter))} m` : null,
    getal(t.plint_meter) ? `plint ${komma(getal(t.plint_meter))} m` : null,
    getal(t.onderkast_verlichting) ? `${getal(t.onderkast_verlichting)} x verlichting` : null,
  ].filter(Boolean);
  const feiten: [string, string][] = [];
  if (g.apparaten.length) feiten.push(["Apparaten", g.apparaten.join(", ")]);
  if (g.werkblad) feiten.push(["Werkblad", g.werkblad + (g.kaart?.werkbladAfgeleid ? " (contour afgeleid van de kasten eronder)" : "")]);
  if (overig.length) feiten.push(["Overig", overig.join(", ")]);

  return (
    <article
      id={`k-${g.aanvraagId}`}
      className="flex scroll-mt-4 flex-col gap-3 rounded-lg border border-[var(--color-line)] bg-white p-4"
    >
      <header className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-[family-name:var(--font-display)] text-lg font-semibold leading-tight text-[var(--color-ink)]">
            {g.naam}
          </h2>
          <p className="mt-0.5 text-[13px] text-[var(--color-muted)]">
            {[datum(g.aangevraagdOp), g.regio, g.projectNaam ? `ontwerp "${g.projectNaam}"` : null].filter(Boolean).join(" · ")}
          </p>
        </div>
        <span className="shrink-0 whitespace-nowrap rounded-full bg-[var(--color-accent-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--color-ink)]">
          {LEAD_STATUS_LABELS[g.status] ?? g.status}
        </span>
      </header>

      {g.kaart ? (
        <div className="rounded-md border border-[var(--color-line)] p-1.5" style={{ background: K.papier }}>
          <Tekening kaart={g.kaart} titel={`Plattegrond ${g.naam}`} />
        </div>
      ) : (
        <p className="rounded-md border border-dashed border-[var(--color-line-strong)] p-3 text-sm text-[var(--color-muted)]">
          Geen tekening: {g.geenKaart ?? "onbekende reden"}.
        </p>
      )}

      {g.gewijzigdNaTelling && (
        <p className="text-[13px] font-medium" style={{ color: K.punt }}>
          Het ontwerp is op {datum(g.gewijzigdNaTelling)} nog opgeslagen, na de telling. Tekening en telling kunnen verschillen.
        </p>
      )}

      {g.telling && (
        <ul className="flex flex-wrap gap-1.5 text-[13px]">
          {chips
            .filter(([n]) => n > 0)
            .map(([n, een, meer]) => (
              <li key={een} className="rounded-md border border-[var(--color-line)] px-2 py-0.5">
                <b className="font-mono font-semibold">{n}</b> {n === 1 ? een : meer}
              </li>
            ))}
          {getal(t.eiland) > 0 && (
            <li className="rounded-md px-2 py-0.5 font-semibold text-white" style={{ background: K.merk }}>
              eiland
            </li>
          )}
          {vertrouwen && (
            <li
              className="rounded-md border px-2 py-0.5"
              style={vertrouwen === "hoog" ? { borderColor: "var(--color-line)", color: K.grijs } : { borderColor: K.punt, color: K.punt }}
            >
              vertrouwen {vertrouwen}
            </li>
          )}
        </ul>
      )}

      {g.kaart && <Rijen rijen={g.kaart.rijen} />}

      {feiten.length > 0 && (
        <dl className="flex flex-col gap-1.5 border-t border-[var(--color-line)] pt-3 text-sm">
          {feiten.map(([wat, tekst]) => (
            <div key={wat} className="grid grid-cols-[5.5rem_1fr] gap-2">
              <dt className="text-[13px] text-[var(--color-muted)]">{wat}</dt>
              <dd>{tekst}</dd>
            </div>
          ))}
        </dl>
      )}

      {aannames.length > 0 && (
        <details className="text-[13px] text-[var(--color-muted)]">
          <summary className="cursor-pointer font-medium text-[var(--color-ink)] underline decoration-dotted underline-offset-4">
            {aannames.length} {aannames.length === 1 ? "aanname" : "aannames"} uit de telling
          </summary>
          <ul className="mt-2 flex list-disc flex-col gap-1 pl-5">
            {aannames.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </details>
      )}

      <footer className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <a href={g.plannerUrl} target="_blank" rel="noreferrer" className="font-semibold text-[var(--color-accent)] underline">
          Open in IKEA-planner
        </a>
        <form action={haalPlattegrondOpnieuw.bind(null, g.ontwerpUuid)}>
          <button type="submit" className="text-[var(--color-muted)] underline hover:text-[var(--color-ink)]">
            Tekening opnieuw ophalen
          </button>
        </form>
      </footer>
    </article>
  );
}

export function Legenda() {
  const vak = "inline-block h-3 w-[18px] shrink-0 rounded-[2px]";
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-[13px] text-[var(--color-muted)]">
      <li className="flex items-center gap-1.5">
        <span className={vak} style={{ background: K.onder, border: `1.5px solid ${K.inkt}` }} />
        onderkast
      </li>
      <li className="flex items-center gap-1.5">
        <span className={vak} style={{ background: K.hoog, border: `1.5px solid ${K.inkt}` }} />
        hoge kast
      </li>
      <li className="flex items-center gap-1.5">
        <span className={vak} style={{ border: `1.5px dashed ${K.boven}` }} />
        bovenkast of kap
      </li>
      <li className="flex items-center gap-1.5">
        <span className={vak} style={{ background: K.werkblad, border: `1.5px solid ${K.werkbladRand}` }} />
        werkblad
      </li>
      <li className="flex items-center gap-1.5">
        <span className={vak} style={{ background: K.obstakel }} />
        obstakel in de ruimte
      </li>
      <li className="flex items-center gap-1.5">
        <span className="inline-block h-2 w-2 shrink-0 rounded-full" style={{ background: K.punt }} />
        punt op de wand
      </li>
      <li className="font-mono text-xs">KK koelkast · VW vaatwasser · OV oven · MG magnetron · AK afzuigkap</li>
    </ul>
  );
}
