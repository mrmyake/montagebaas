/**
 * Plattegrond uit het projectbestand van de IKEA-planner. PUUR.
 *
 * `project.bmProjURL` wijst naar een .BMPROJ op S3: JSON met de ruimte (muren,
 * deuren, ramen), elke geplaatste kast (positie, draaiing, maten) en de
 * werkbladen. Dit bestand haalt daar het weinige uit dat de keukenkaart in
 * /admin/keukens nodig heeft; de tekening zelf staat in keukenkaart.ts. Wat
 * hier uitkomt gaat als jsonb in `planner_plattegronden.plattegrond`.
 *
 * Assen: mm, x naar rechts, y naar achteren (wiskundig; SVG spiegelt y). Een
 * kast heeft zijn oorsprong in het midden. Lokaal +y is de achterkant (tegen de
 * muur), lokaal +x is rechts als je voor de kast staat. `transfo` is een 4x4
 * kolom-matrix: [0,1] = lokale x-as, [4,5] = lokale y-as, [12,13,14] = positie.
 */

export type Punt = [number, number];

export interface PlattegrondKast {
  id: string;
  dbId: string | null; // 'ASL-…' positie, 'MSC-…' ruimte-object, null bij een aangepaste kast
  x: number;
  y: number;
  z: number; // hoogte van de onderkant boven de vloer
  ax: Punt;
  ay: Punt;
  b: number;
  d: number;
  h: number | null;
  /** Gekozen onderdelen die iets over de kast zeggen (zie ONDERDELEN): parameter → IKEA-id. */
  onderdelen: Record<string, string>;
}

export interface PlattegrondData {
  versie: 1;
  muren: { a: Punt; b: Punt; dikte: number; laag: boolean }[];
  openingen: { x: number; y: number; ax: Punt; breedte: number; raam: boolean }[];
  kasten: PlattegrondKast[];
  /** `punten` alleen bij een met de hand getekend blad; anders volgt het blad de kasten in `kastIds`. */
  werkbladen: { punten: Punt[] | null; kastIds: string[]; materiaal: string | null }[];
}

/** Parameters van een kast die we bewaren; de rest (fronten, poten, grepen) zegt niets over de plattegrond. */
export const ONDERDELEN = [
  "fridge",
  "freezer",
  "dishWasher",
  "hob",
  "extractorHob",
  "oven",
  "combiOven",
  "smallOven400",
  "micro",
  "hood",
  "integratedFan",
  "sink",
  "tap",
  "fillerPiece",
  "coverPanel",
] as const;

/** Een muur lager dan dit is een open zijde die de klant in de planner als lijn heeft getrokken. */
const LAGE_MUUR_MM = 400;
/** Een opening die hoger dan dit boven de vloer begint is een raam, anders een deur of doorgang. */
const RAAM_VANAF_MM = 300;

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const lijst = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const getal = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const mm = (v: number) => Math.round(v) || 0;
/** Asrichting op 4 decimalen: genoeg voor een nette tekening, en -0 wordt 0. */
const as = (v: number) => Math.round(v * 1e4) / 1e4 || 0;

function punt(v: unknown): Punt | null {
  const x = getal(obj(v).x), y = getal(obj(v).y);
  return x === null || y === null ? null : [mm(x), mm(y)];
}

/** Losse lijnstukken (in willekeurige volgorde en richting) aaneenrijgen tot één veelhoek. */
export function rijgAaneen(stukken: [Punt, Punt][]): Punt[] {
  if (!stukken.length) return [];
  const dichtbij = (p: Punt, q: Punt) => Math.abs(p[0] - q[0]) < 4 && Math.abs(p[1] - q[1]) < 4;
  const over = stukken.slice(1);
  const uit: Punt[] = [stukken[0][0], stukken[0][1]];
  while (over.length) {
    const eind = uit[uit.length - 1];
    const i = over.findIndex(([a, b]) => dichtbij(a, eind) || dichtbij(b, eind));
    if (i < 0) break;
    const [a, b] = over.splice(i, 1)[0];
    uit.push(dichtbij(a, eind) ? b : a);
  }
  if (uit.length > 1 && dichtbij(uit[0], uit[uit.length - 1])) uit.pop();
  return uit;
}

function leesKast(ruw: unknown): PlattegrondKast | null {
  const f = obj(ruw);
  const t = lijst(f.transfo).map(getal);
  if (t.length < 16 || [0, 1, 4, 5, 12, 13, 14].some((i) => t[i] === null)) return null;

  const maten: Record<string, number> = {};
  const onderdelen: Record<string, string> = {};
  for (const p of lijst(f.parametersConfig).map(obj)) {
    const naam = typeof p.paramID === "string" ? p.paramID : null;
    if (!naam) continue;
    const waarde = getal(p.value);
    if (waarde !== null && (naam === "width" || naam === "depth" || naam === "height")) maten[naam] = waarde;
    const dbId = obj(p.value).dbId;
    if (typeof dbId === "string" && (ONDERDELEN as readonly string[]).includes(naam)) onderdelen[naam] = dbId;
  }
  // Zonder breedte en diepte is het geen kast of object (bijv. een los artikel op het blad).
  if (!(maten.width > 0) || !(maten.depth > 0)) return null;

  return {
    id: typeof f.uuid === "string" ? f.uuid : "",
    dbId: typeof f.dbId === "string" ? f.dbId : null,
    x: mm(t[12]!),
    y: mm(t[13]!),
    z: mm(t[14]!),
    ax: [as(t[0]!), as(t[1]!)],
    ay: [as(t[4]!), as(t[5]!)],
    b: Math.round(maten.width * 10) / 10,
    d: Math.round(maten.depth * 10) / 10,
    h: maten.height > 0 ? mm(maten.height) : null,
    onderdelen,
  };
}

function leesWerkblad(ruw: unknown): PlattegrondData["werkbladen"][number] {
  const w = obj(ruw);
  // transfoWT2D is 3x3 kolom-matrix: [0,1] x-as, [3,4] y-as, [6,7] verschuiving.
  const t = lijst(w.transfoWT2D).map(getal);
  const stukken: [Punt, Punt][] = [];
  for (const e of lijst(obj(w.sketch).edges)) {
    const v = lijst(obj(e).vertices);
    const a = obj(v[0]), b = obj(v[1]);
    const ok = [a.x, a.y, b.x, b.y].every((n) => getal(n) !== null) && t.length >= 9 && t.every((n) => n !== null);
    if (!ok) continue;
    const naarWereld = (p: Obj): Punt => [
      mm(t[6]! + (p.x as number) * t[0]! + (p.y as number) * t[3]!),
      mm(t[7]! + (p.x as number) * t[1]! + (p.y as number) * t[4]!),
    ];
    stukken.push([naarWereld(a), naarWereld(b)]);
  }
  const punten = rijgAaneen(stukken);
  const materiaal = obj(obj(w.parameters).worktopMaterial).value;
  return {
    punten: punten.length >= 3 ? punten : null,
    kastIds: lijst(w.furnitureIDs).filter((id): id is string => typeof id === "string"),
    materiaal: typeof materiaal === "string" ? materiaal : null,
  };
}

/**
 * Leest de plattegrond uit een geparst .BMPROJ. Geeft null als er geen enkele
 * kast met maten in staat: dan valt er niets te tekenen.
 */
export function leesPlattegrond(bmproj: unknown): PlattegrondData | null {
  const uit: PlattegrondData = { versie: 1, muren: [], openingen: [], kasten: [], werkbladen: [] };

  for (const gebouw of lijst(obj(obj(obj(bmproj).core).buildingDocument).buildings)) {
    for (const laag of lijst(obj(gebouw).levels).map(obj)) {
      for (const m of lijst(laag.walls).map(obj)) {
        const v = lijst(obj(m.edge).vertices);
        const a = punt(v[0]), b = punt(v[1]);
        if (!a || !b) continue;
        uit.muren.push({ a, b, dikte: mm(getal(m.thickness) ?? 150), laag: (getal(m.height) ?? 2500) < LAGE_MUUR_MM });
      }
      for (const o of lijst(laag.bays).map(obj)) {
        const t = lijst(o.transfo).map(getal);
        if (t.length < 16 || [0, 1, 12, 13, 14].some((i) => t[i] === null)) continue;
        const breedte = lijst(obj(o.resourceInfo).parameters)
          .map(obj)
          .find((p) => p.id === "width");
        uit.openingen.push({
          x: mm(t[12]!),
          y: mm(t[13]!),
          ax: [as(t[0]!), as(t[1]!)],
          breedte: mm(getal(breedte?.value) ?? 900),
          raam: t[14]! > RAAM_VANAF_MM,
        });
      }
      for (const f of lijst(laag.furnitures)) {
        const kast = leesKast(f);
        if (kast) uit.kasten.push(kast);
      }
    }
  }

  for (const stapel of lijst(obj(bmproj).linkedStacks)) {
    for (const app of lijst(obj(stapel).linkedApps)) {
      for (const w of lijst(obj(obj(obj(app).data).linears).worktops)) uit.werkbladen.push(leesWerkblad(w));
    }
  }

  return uit.kasten.length ? uit : null;
}

/**
 * Het projectbestand mag alleen van IKEA's eigen bucket komen: de URL komt uit
 * een API-antwoord en wordt server-side opgehaald.
 */
export function isProjectbestandUrl(url: unknown): url is string {
  if (typeof url !== "string") return false;
  try {
    const u = new URL(url);
    return (
      u.protocol === "https:" &&
      /^byme-ikea-prod\.s3[.-][a-z0-9-]+\.amazonaws\.com$/.test(u.hostname) &&
      /\.BMPROJ$/i.test(u.pathname)
    );
  } catch {
    return false;
  }
}
