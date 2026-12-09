/**
 * Van plattegrond (plattegrond.ts) naar de keukenkaart in /admin/keukens: een
 * bovenaanzicht als lijst vormen, plus de kastrijen als leesbare regel. PUUR.
 *
 * Alle coördinaten in `vormen` zijn al SVG-coördinaten (mm, y naar beneden),
 * zodat het component alleen nog hoeft te tekenen.
 */
import type { PlattegrondData, PlattegrondKast, Punt } from "./plattegrond.ts";

export type KastSoort = "onder" | "hoog" | "boven" | "kap" | "passtuk" | "obstakel" | "punt";

/** Vanaf deze hoogte boven de vloer hangt of staat een kast boven het werkblad. */
const BOVEN_VANAF_MM = 700;
const HOOG_VANAF_MM = 1900;
/** Kasten met de achterkant binnen deze afstand op één lijn horen bij dezelfde rij. */
const RIJ_TOLERANTIE_MM = 120;
/** Hoeveel een werkblad standaard voor de kast uitsteekt (635 op 600 diep). */
const WERKBLAD_OVERSTEK_MM = 35;

export function kastSoort(k: PlattegrondKast): KastSoort {
  // MSC = wat de klant zelf in de ruimte zette: een koof of leiding, of een klein punt op de wand.
  if (k.dbId?.startsWith("MSC-")) return k.b <= 220 && k.d <= 60 ? "punt" : "obstakel";
  if (k.onderdelen.fillerPiece || k.onderdelen.coverPanel || k.b < 150) return "passtuk";
  if (k.onderdelen.hood) return "kap";
  if (k.z >= BOVEN_VANAF_MM) return "boven";
  if ((k.h ?? 0) >= HOOG_VANAF_MM) return "hoog";
  return "onder";
}

/**
 * Wat er in of op de kast zit. Uit de gekozen onderdelen en, voor een nis
 * zonder gekozen apparaat, uit de omschrijving van de positie ("Onderkast voor
 * kookplaat met lades").
 */
export function kastKenmerken(k: PlattegrondKast, omschrijving = ""): string[] {
  const o = k.onderdelen;
  const t = omschrijving.toLowerCase();
  const uit: string[] = [];
  if (o.fridge || o.freezer || /koelkast|vriezer/.test(t)) uit.push("koelkast");
  if (o.dishWasher || t.includes("vaatwasser")) uit.push("vaatwasser");
  if (o.sink || t.includes("spoelbak")) uit.push("spoelbak");
  if (o.hob || o.extractorHob || t.includes("kookplaat")) {
    uit.push(o.extractorHob || t.includes("afzuiging") ? "kookplaat met afzuiging" : "kookplaat");
  }
  if (o.oven || o.combiOven || o.smallOven400 || /\boven\b/.test(t)) uit.push("oven");
  if (o.micro || t.includes("magnetron")) uit.push("magnetron");
  if (o.hood || o.integratedFan || t.includes("afzuigkap")) uit.push("afzuigkap");
  if (t.includes("hoekkast")) uit.push("hoekkast");
  return uit;
}

const CODE: Record<string, string> = { koelkast: "KK", vaatwasser: "VW", oven: "OV", magnetron: "MG" };

export type Vorm =
  | { t: "vlak"; k: "werkblad" | "spoelbak" | "opening" | KastSoort; p: Punt[] }
  | { t: "lijn"; k: "voorkant" | "muur" | "muur-laag" | "raam" | "deur" | "schaal"; a: Punt; b: Punt; dikte?: number }
  | { t: "rond"; k: "symbool" | "kraan" | "punt" | "nummer"; c: Punt; r: number }
  | { t: "tekst"; k: "maat" | "maat-boven" | "nummer" | "schaal"; c: Punt; s: string; grootte: number };

export interface RijItem {
  breedte: number;
  soort: KastSoort;
  kenmerken: string[];
  /** Open ruimte tussen deze kast en de vorige in de rij (0 = sluit aan). */
  ruimteErvoor: number;
}

export interface Rij {
  nr: number;
  laag: RijItem[]; // onderkasten, hoge kasten en passtukken
  boven: RijItem[]; // bovenkasten en afzuigkap
}

export interface Keukenkaart {
  viewBox: [number, number, number, number];
  vormen: Vorm[];
  rijen: Rij[];
  aantallen: { onder: number; hoog: number; boven: number };
  /** Volgt het werkblad in de tekening de kasten omdat IKEA geen contour bewaarde? */
  werkbladAfgeleid: boolean;
}

/** Punt in de lokale assen van een kast → wereld. */
const wereld = (k: PlattegrondKast, lx: number, ly: number): Punt => [
  k.x + lx * k.ax[0] + ly * k.ay[0],
  k.y + lx * k.ax[1] + ly * k.ay[1],
];
const svg = ([x, y]: Punt): Punt => [Math.round(x), Math.round(-y) || 0];

/** De vier hoeken van een kast; `voorExtra` schuift de voorkant naar voren (werkblad-overstek). */
export function kastHoeken(k: PlattegrondKast, voorExtra = 0): Punt[] {
  const b2 = k.b / 2, d2 = k.d / 2;
  return [wereld(k, -b2, -d2 - voorExtra), wereld(k, b2, -d2 - voorExtra), wereld(k, b2, d2), wereld(k, -b2, d2)];
}

/** Breedte in cm zoals je hem zegt: 60, 127,5. */
export function cm(mm: number): string {
  const v = Math.round(mm) / 10;
  return Number.isInteger(v) ? String(v) : v.toFixed(1).replace(".", ",");
}

const langs = (k: PlattegrondKast) => k.x * k.ax[0] + k.y * k.ax[1];

function maakRijen(kasten: { k: PlattegrondKast; soort: KastSoort; kenmerken: string[] }[]) {
  type Lid = (typeof kasten)[number];
  const groepen: { hoek: number; achter: number; leden: Lid[] }[] = [];
  for (const lid of kasten) {
    const { k } = lid;
    const hoek = ((Math.round((Math.atan2(k.ax[1], k.ax[0]) * 180) / Math.PI / 5) * 5) % 360 + 360) % 360;
    const achter = k.x * k.ay[0] + k.y * k.ay[1] + k.d / 2;
    let g = groepen.find((x) => x.hoek === hoek && Math.abs(x.achter - achter) < RIJ_TOLERANTIE_MM);
    if (!g) groepen.push((g = { hoek, achter, leden: [] }));
    g.leden.push(lid);
  }
  return groepen
    .map((g) => {
      const opVolgorde = [...g.leden].sort((a, b) => langs(a.k) - langs(b.k));
      return {
        laag: opVolgorde.filter((l) => l.soort === "onder" || l.soort === "hoog" || l.soort === "passtuk"),
        boven: opVolgorde.filter((l) => l.soort === "boven" || l.soort === "kap"),
      };
    })
    // Een los dekpaneel is geen rij.
    .filter((r) => [...r.laag, ...r.boven].some((l) => l.soort !== "passtuk"))
    .sort((a, b) => som([...b.laag, ...b.boven]) - som([...a.laag, ...a.boven]));

  function som(leden: Lid[]) {
    return leden.reduce((n, l) => n + l.k.b, 0);
  }
}

function alsItems(leden: { k: PlattegrondKast; soort: KastSoort; kenmerken: string[] }[]): RijItem[] {
  return leden.map((l, i) => {
    const vorige = leden[i - 1]?.k;
    const ruimte = vorige ? langs(l.k) - l.k.b / 2 - (langs(vorige) + vorige.b / 2) : 0;
    return { breedte: l.k.b, soort: l.soort, kenmerken: l.kenmerken, ruimteErvoor: ruimte > 40 ? Math.round(ruimte) : 0 };
  });
}

/**
 * Bouwt de keukenkaart. `omschrijvingen`: per positie-id (ASL-…) de omschrijving
 * uit ikea_artikelen; mag leeg zijn, dan ontbreken alleen de nissen zonder apparaat.
 */
export function maakKeukenkaart(p: PlattegrondData, omschrijvingen: Record<string, string> = {}): Keukenkaart {
  const alle = p.kasten.map((k) => ({
    k,
    soort: kastSoort(k),
    kenmerken: kastKenmerken(k, k.dbId ? omschrijvingen[k.dbId] : ""),
  }));
  const kasten = alle.filter((x) => x.soort !== "obstakel" && x.soort !== "punt");
  const opId = new Map(alle.map((x) => [x.k.id, x]));

  // Werkbladen: de getekende contour, of anders de onderkasten eronder met overstek.
  let werkbladAfgeleid = false;
  const bladen: Punt[][] = [];
  for (const w of p.werkbladen) {
    if (w.punten) {
      bladen.push(w.punten);
      continue;
    }
    for (const id of w.kastIds) {
      const x = opId.get(id);
      if (x?.soort === "onder") {
        bladen.push(kastHoeken(x.k, WERKBLAD_OVERSTEK_MM));
        werkbladAfgeleid = true;
      }
    }
  }

  // Uitsnede: de keuken met marge, maar niet verder dan de ruimte.
  const keukenPunten = [...kasten.flatMap((x) => kastHoeken(x.k)), ...bladen.flat()];
  const muurPunten = p.muren.flatMap((m) => [m.a, m.b]);
  const bereik = (ps: Punt[], i: 0 | 1): [number, number] => [Math.min(...ps.map((q) => q[i])), Math.max(...ps.map((q) => q[i]))];
  const basis = keukenPunten.length ? keukenPunten : muurPunten;
  const [kx0, kx1] = bereik(basis, 0), [ky0, ky1] = bereik(basis, 1);
  const ruimte = muurPunten.length ? muurPunten : basis;
  const [rx0, rx1] = bereik(ruimte, 0), [ry0, ry1] = bereik(ruimte, 1);
  const MARGE = 850, BUITEN_MUUR = 620;
  const x0 = Math.max(kx0 - MARGE, rx0 - BUITEN_MUUR), x1 = Math.min(kx1 + MARGE, rx1 + BUITEN_MUUR);
  const y0 = Math.max(ky0 - MARGE, ry0 - BUITEN_MUUR), y1 = Math.min(ky1 + MARGE, ry1 + BUITEN_MUUR);
  const vb = x1 - x0, vh = y1 - y0;
  const letter = Math.round(Math.max(vb, vh * 0.8) / 34);
  const TEKEN = 0.62; // breedte van één teken t.o.v. de lettergrootte (monospace)

  const vormen: Vorm[] = [];
  const vlak = (k: Extract<Vorm, { t: "vlak" }>["k"], ps: Punt[]) => vormen.push({ t: "vlak", k, p: ps.map(svg) });

  for (const b of bladen) vlak("werkblad", b);
  for (const x of alle) if (x.soort === "obstakel") vlak("obstakel", kastHoeken(x.k));
  for (const x of kasten) if (x.soort !== "boven" && x.soort !== "kap") vlak(x.soort, kastHoeken(x.k));

  for (const { k, soort, kenmerken } of kasten) {
    if (soort !== "onder" && soort !== "hoog") continue;
    vormen.push({ t: "lijn", k: "voorkant", a: svg(wereld(k, -k.b / 2, -k.d / 2)), b: svg(wereld(k, k.b / 2, -k.d / 2)) });
    if (kenmerken.includes("spoelbak")) {
      const sb = Math.min(k.b * 0.64, 520), sd = k.d * 0.36, van = k.d * 0.05;
      vlak("spoelbak", [wereld(k, -sb / 2, van), wereld(k, sb / 2, van), wereld(k, sb / 2, van + sd), wereld(k, -sb / 2, van + sd)]);
      vormen.push({ t: "rond", k: "kraan", c: svg(wereld(k, 0, k.d * 0.45)), r: 22 });
    }
    if (kenmerken.some((x) => x.startsWith("kookplaat"))) {
      for (const sx of [-0.21, 0.21]) {
        for (const sy of [0.1, 0.33]) {
          vormen.push({ t: "rond", k: "symbool", c: svg(wereld(k, sx * k.b, sy * k.d)), r: Math.round(Math.min(k.b, k.d) * 0.085) });
        }
      }
    }
  }
  for (const x of kasten) if (x.soort === "boven" || x.soort === "kap") vlak(x.soort, kastHoeken(x.k));

  for (const m of p.muren) {
    vormen.push({ t: "lijn", k: m.laag ? "muur-laag" : "muur", a: svg(m.a), b: svg(m.b), dikte: m.laag ? 26 : m.dikte });
  }
  for (const o of p.openingen) {
    const ay: Punt = [-o.ax[1], o.ax[0]];
    const W = (lx: number, ly: number): Punt => [o.x + lx * o.ax[0] + ly * ay[0], o.y + lx * o.ax[1] + ly * ay[1]];
    const b2 = o.breedte / 2, D = 82;
    vlak("opening", [W(-b2, -D), W(b2, -D), W(b2, D), W(-b2, D)]);
    if (o.raam) {
      vormen.push({ t: "lijn", k: "raam", a: svg(W(-b2, -30)), b: svg(W(b2, -30)) });
      vormen.push({ t: "lijn", k: "raam", a: svg(W(-b2, 30)), b: svg(W(b2, 30)) });
    } else {
      vormen.push({ t: "lijn", k: "deur", a: svg(W(-b2, -D)), b: svg(W(-b2, D)) });
      vormen.push({ t: "lijn", k: "deur", a: svg(W(b2, -D)), b: svg(W(b2, D)) });
    }
  }
  for (const x of alle) if (x.soort === "punt") vormen.push({ t: "rond", k: "punt", c: svg([x.k.x, x.k.y]), r: 48 });

  // Maten: in de kast voor onder en hoog, buiten de muur voor boven.
  for (const { k, soort, kenmerken } of kasten) {
    if (soort === "passtuk") continue;
    const hx = Math.abs(k.ax[0]), hy = Math.abs(k.ax[1]); // hx = 1: de rij loopt horizontaal
    if (soort === "onder" || soort === "hoog") {
      const ruimteInKast = k.b * hx + k.d * hy;
      const code = kenmerken.map((x) => CODE[x]).find(Boolean);
      let s = cm(k.b) + (code ? ` ${code}` : "");
      if (s.length * TEKEN * letter > ruimteInKast * 0.92) s = cm(k.b);
      if (s.length * TEKEN * letter > ruimteInKast * 1.25) continue;
      const metSymbool = kenmerken.includes("spoelbak") || kenmerken.some((x) => x.startsWith("kookplaat"));
      const naarVoren = k.d * (0.29 * hx + (metSymbool ? 0.12 : 0) * hy);
      vormen.push({ t: "tekst", k: "maat", c: svg(wereld(k, 0, -naarVoren)), s, grootte: letter });
    } else {
      const s = cm(k.b) + (kenmerken.includes("afzuigkap") ? " AK" : "");
      const breed = s.length * TEKEN * letter;
      const naarAchter = k.d / 2 + 150 + letter * 0.3 + (hy * breed) / 2 + hx * letter * 0.5;
      vormen.push({ t: "tekst", k: "maat-boven", c: svg(wereld(k, 0, naarAchter)), s, grootte: letter });
    }
  }

  // Rijen, met het nummer voor de eerste kast van elke rij.
  const rijen: Rij[] = maakRijen(kasten).map((r, i) => {
    const eerste = (r.laag[0] ?? r.boven[0]).k;
    const straal = letter * 0.72;
    const c = svg(wereld(eerste, -eerste.b / 2 + straal, -eerste.d / 2 - straal - 70));
    vormen.push({ t: "rond", k: "nummer", c, r: Math.round(straal) });
    vormen.push({ t: "tekst", k: "nummer", c, s: String(i + 1), grootte: Math.round(letter * 0.9) });
    return { nr: i + 1, laag: alsItems(r.laag), boven: alsItems(r.boven) };
  });

  // Schaalbalk van 1 meter in een eigen strook onder de tekening, zodat hij nooit over een muur valt.
  const strook = letter * 2.4;
  const sx = x0 + vb * 0.035, sy = y0 - strook * 0.5;
  vormen.push({ t: "lijn", k: "schaal", a: svg([sx, sy]), b: svg([sx + 1000, sy]) });
  vormen.push({ t: "tekst", k: "schaal", c: svg([sx + 1000 + letter * 1.6, sy]), s: "1 m", grootte: Math.round(letter * 0.85) });

  const tel = (s: KastSoort) => kasten.filter((x) => x.soort === s).length;
  return {
    viewBox: [Math.round(x0), Math.round(-y1), Math.round(vb), Math.round(vh + strook)],
    vormen,
    rijen,
    aantallen: { onder: tel("onder"), hoog: tel("hoog"), boven: tel("boven") },
    werkbladAfgeleid,
  };
}

const MATERIAAL: Record<string, string> = {
  porcelain: "keramiek",
  laminate: "laminaat",
  "glass composite": "composiet",
  wood: "hout",
  quartz: "kwarts",
  stone: "steen",
};

/** "keramiek" of "composiet, 5 delen"; null zonder werkblad. Onbekend materiaal blijft zoals IKEA het noemt. */
export function werkbladTekst(p: PlattegrondData): string | null {
  if (!p.werkbladen.length) return null;
  const soorten = [...new Set(p.werkbladen.map((w) => (w.materiaal ? (MATERIAAL[w.materiaal] ?? w.materiaal) : "onbekend")))].sort();
  return soorten.join(", ") + (p.werkbladen.length > 1 ? `, ${p.werkbladen.length} delen` : "");
}

/** Ids van de gekozen apparaten, spoelbak en kraan (voor het opzoeken van de namen). */
export function apparaatIds(p: PlattegrondData): string[] {
  const uit = new Set<string>();
  for (const k of p.kasten) {
    for (const [naam, id] of Object.entries(k.onderdelen)) {
      if (naam !== "fillerPiece" && naam !== "coverPanel") uit.add(id);
    }
  }
  return [...uit];
}

/**
 * Leesbare apparatenlijst. `artikelen`: naam en omschrijving per id uit
 * ikea_artikelen. Een spoelbak heeft geen artikelrij; de modelnaam zit in het id
 * ("SCP-1904_kilsviken_sink…").
 */
export function apparaatNamen(
  p: PlattegrondData,
  artikelen: Record<string, { naam: string; omschrijving: string; maat: string | null }>
): string[] {
  const uit: string[] = [];
  for (const id of apparaatIds(p)) {
    const a = artikelen[id];
    if (a?.naam) {
      const wat = a.omschrijving.split(",")[0].trim();
      uit.push([a.naam, wat, a.maat].filter(Boolean).join(" "));
    } else {
      const m = id.match(/^SCP-\d+_([a-z]+)_sink/i);
      if (m) uit.push(`${m[1].toUpperCase()} spoelbak`);
    }
  }
  return [...new Set(uit)];
}
