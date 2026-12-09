// Plattegrond uit het projectbestand en de keukenkaart die ervan gemaakt wordt.
// Draaien: `npm test`. De fixture is het eigen testontwerp 36FDA15A (eiland),
// ingekort tot de velden die leesPlattegrond leest. Geen klantontwerpen in git.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isProjectbestandUrl, leesPlattegrond, rijgAaneen, type PlattegrondKast } from "./plattegrond.ts";
import { apparaatNamen, cm, kastHoeken, kastKenmerken, kastSoort, maakKeukenkaart, werkbladTekst } from "./keukenkaart.ts";

const fixture = JSON.parse(readFileSync(new URL("./__fixtures__/projectbestand-36FDA15A.json", import.meta.url), "utf8"));

const kast = (over: Partial<PlattegrondKast>): PlattegrondKast => ({
  id: "k", dbId: null, x: 0, y: 0, z: 0, ax: [1, 0], ay: [0, 1], b: 600, d: 600, h: 802, onderdelen: {}, ...over,
});

/** Een kast zoals hij in het projectbestand staat. `hoek` in graden, tegen de klok in. */
function ruweKast(uuid: string, x: number, y: number, z: number, hoek: number, params: Record<string, unknown>, dbId: string | null = "ASL-1-NL") {
  const c = Math.cos((hoek * Math.PI) / 180), s = Math.sin((hoek * Math.PI) / 180);
  return {
    uuid,
    dbId,
    transfo: [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, x, y, z, 1],
    parametersConfig: Object.entries(params).map(([paramID, value]) => ({ paramID, value })),
  };
}

const bestand = (laag: object, werkbladen: object[] = []) => ({
  core: { buildingDocument: { buildings: [{ levels: [laag] }] } },
  linkedStacks: [{ linkedApps: [{ data: { linears: { worktops: werkbladen } } }] }, { linkedApps: [{ data: {} }] }],
});

test("leesPlattegrond: het eigen testontwerp", () => {
  const p = leesPlattegrond(fixture)!;
  assert.equal(p.versie, 1);
  assert.equal(p.muren.length, 4);
  assert.equal(p.openingen.length, 2);
  assert.equal(p.kasten.length, 10);
  assert.deepEqual(p.werkbladen.map((w) => [w.punten, w.kastIds.length, w.materiaal]), [[null, 2, "laminate"], [null, 4, "laminate"]]);
  // De 80 cm onderkast voor de kookplaat staat een kwartslag gedraaid tegen de linkermuur.
  const kookplaat = p.kasten.find((k) => k.dbId === "ASL-44460978-NL")!;
  assert.deepEqual([kookplaat.x, kookplaat.y, kookplaat.z, kookplaat.b, kookplaat.d, kookplaat.h], [-1700, 996, 0, 800, 600, 802]);
  assert.deepEqual([kookplaat.ax, kookplaat.ay], [[0, 1], [-1, 0]]);
  // Klein genoeg voor een jsonb-kolom per ontwerp.
  assert.ok(JSON.stringify(p).length < 5000);
});

test("leesPlattegrond: maten, onderdelen, lage muur, raam en deur", () => {
  const p = leesPlattegrond(
    bestand({
      walls: [
        { edge: { vertices: [{ x: 0, y: 0 }, { x: 3000.4, y: 0 }] }, thickness: 150, height: 2600 },
        { edge: { vertices: [{ x: 0, y: 0 }, { x: 0, y: 2000 }] }, thickness: 100, height: 100 },
        { edge: { vertices: [{ x: 0 }] } },
      ],
      bays: [
        { transfo: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 500, 0, 1100, 1], resourceInfo: { parameters: [{ id: "width", value: 1200 }] } },
        { transfo: [0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, 0, 900, 0, 1], resourceInfo: { parameters: [] } },
      ],
      furnitures: [
        ruweKast("A", 300, -375, 0, 180, {
          width: 600,
          depth: 600,
          height: 2200,
          legHeight: 80,
          fridge: { dbId: "ART-1-NL", isUserProduct: false },
          front: { dbId: "SCP-front" },
          topLight: null,
        }),
        ruweKast("los-artikel", 0, 0, 900, 0, { handle: { dbId: "ART-9-NL" } }),
        { uuid: "kapot", transfo: [1, 0] },
      ],
    })
  )!;
  assert.deepEqual(p.muren, [
    { a: [0, 0], b: [3000, 0], dikte: 150, laag: false },
    { a: [0, 0], b: [0, 2000], dikte: 100, laag: true },
  ]);
  assert.deepEqual(p.openingen, [
    { x: 500, y: 0, ax: [1, 0], breedte: 1200, raam: true },
    { x: 0, y: 900, ax: [0, 1], breedte: 900, raam: false },
  ]);
  assert.equal(p.kasten.length, 1);
  assert.deepEqual(p.kasten[0], {
    id: "A", dbId: "ASL-1-NL", x: 300, y: -375, z: 0, ax: [-1, 0], ay: [0, -1], b: 600, d: 600, h: 2200,
    onderdelen: { fridge: "ART-1-NL" },
  });
});

test("leesPlattegrond: een met de hand getekend werkblad krijgt zijn contour in wereldcoördinaten", () => {
  // L-blad; de schets staat lokaal en een kwartslag gedraaid (zoals IKEA hem bewaart).
  const p = leesPlattegrond(
    bestand({ furnitures: [ruweKast("A", 0, 0, 0, 0, { width: 600, depth: 600 })] }, [
      {
        mode: 2,
        transfoWT2D: [0, -1, 0, 1, 0, 0, 1536, 377, 1],
        furnitureIDs: ["A", 7],
        parameters: { worktopMaterial: { value: "porcelain" } },
        sketch: {
          edges: [
            { vertices: [{ x: -878, y: -1884 }, { x: -243, y: -1885 }] },
            { vertices: [{ x: -243, y: -318 }, { x: -243, y: -1885 }] },
            { vertices: [{ x: 878, y: -317 }, { x: -243, y: -318 }] },
            { vertices: [{ x: 878, y: -317 }, { x: 877, y: 318 }] },
            { vertices: [{ x: 877, y: 318 }, { x: -878, y: 318 }] },
            { vertices: [{ x: -878, y: 318 }, { x: -878, y: -1884 }] },
          ],
        },
      },
    ])
  )!;
  assert.deepEqual(p.werkbladen, [
    { punten: [[-348, 1255], [-349, 620], [1218, 620], [1219, -501], [1854, -500], [1854, 1255]], kastIds: ["A"], materiaal: "porcelain" },
  ]);
  assert.equal(werkbladTekst(p), "keramiek");
});

test("leesPlattegrond: niets te tekenen → null, ook bij onzin", () => {
  for (const v of [null, "tekst", {}, { core: { buildingDocument: { buildings: "x" } } }, bestand({ walls: [], furnitures: [] })]) {
    assert.equal(leesPlattegrond(v), null);
  }
});

test("rijgAaneen: losse lijnstukken in willekeurige volgorde en richting", () => {
  assert.deepEqual(rijgAaneen([[[0, 0], [10, 0]], [[0, 10], [0, 0]], [[10, 10], [10, 0]], [[0, 10], [10, 10]]]), [[0, 0], [10, 0], [10, 10], [0, 10]]);
  assert.deepEqual(rijgAaneen([]), []);
});

test("isProjectbestandUrl: alleen https op IKEA's bucket, en alleen een .BMPROJ", () => {
  const u = "36FDA15A-7C94-436F-ABEA-0C4BEB046ED6";
  assert.ok(isProjectbestandUrl(`https://byme-ikea-prod.s3.eu-west-1.amazonaws.com/data/homebymeProjects/${u}/${u}.BMPROJ`));
  for (const fout of [
    `http://byme-ikea-prod.s3.eu-west-1.amazonaws.com/${u}.BMPROJ`,
    `https://byme-ikea-prod.s3.eu-west-1.amazonaws.com.evil.example/${u}.BMPROJ`,
    `https://andere-bucket.s3.eu-west-1.amazonaws.com/${u}.BMPROJ`,
    `https://byme-ikea-prod.s3.eu-west-1.amazonaws.com/${u}.json`,
    "https://localhost/x.BMPROJ",
    "geen url",
    undefined,
  ]) {
    assert.equal(isProjectbestandUrl(fout), false, String(fout));
  }
});

test("kastSoort", () => {
  assert.equal(kastSoort(kast({})), "onder");
  assert.equal(kastSoort(kast({ h: 2200 })), "hoog");
  assert.equal(kastSoort(kast({ z: 1480, h: 800, d: 376 })), "boven");
  assert.equal(kastSoort(kast({ z: 1570, onderdelen: { hood: "ART-1-NL" } })), "kap");
  assert.equal(kastSoort(kast({ b: 83, h: 2200, onderdelen: { fillerPiece: "SCP-x" } })), "passtuk");
  assert.equal(kastSoort(kast({ b: 12, d: 130, h: 2400 })), "passtuk");
  assert.equal(kastSoort(kast({ dbId: "MSC-42460630-NL", b: 1020, d: 280, h: 3000 })), "obstakel");
  assert.equal(kastSoort(kast({ dbId: "MSC-42460767-NL", b: 155, d: 19, z: 1036 })), "punt");
});

test("kastKenmerken: uit de gekozen onderdelen, of uit de omschrijving bij een lege nis", () => {
  assert.deepEqual(kastKenmerken(kast({ onderdelen: { fridge: "ART-1" } })), ["koelkast"]);
  assert.deepEqual(kastKenmerken(kast({ onderdelen: { hob: "ART-1", smallOven400: "ART-2" } })), ["kookplaat", "oven"]);
  assert.deepEqual(kastKenmerken(kast({ onderdelen: { sink: "SCP-1", tap: "ART-3" } })), ["spoelbak"]);
  assert.deepEqual(kastKenmerken(kast({}), "Inbouwvaatwasser"), ["vaatwasser"]);
  assert.deepEqual(kastKenmerken(kast({}), "Onderkast voor kookplaat met geïntegreerde afzuiging en lades"), ["kookplaat met afzuiging"]);
  assert.deepEqual(kastKenmerken(kast({}), "Hoge kast voor oven met planken en lades"), ["oven"]);
  assert.deepEqual(kastKenmerken(kast({}), "Bovenkast met planken voor geïntegreerde afzuigkap"), ["afzuigkap"]);
  // "bovenkast" is geen oven.
  assert.deepEqual(kastKenmerken(kast({}), "Bovenkast met planken"), []);
  assert.deepEqual(kastKenmerken(kast({}), "Onderhoekkast met uittrekbare inrichting"), ["hoekkast"]);
});

test("kastHoeken: achterkant is lokaal +y, het werkblad steekt aan de voorkant uit", () => {
  // Kwartslag gedraaid: achterkant wijst naar -x.
  const k = kast({ x: 1000, y: 500, ax: [0, 1], ay: [-1, 0], b: 800, d: 600 });
  assert.deepEqual(kastHoeken(k), [[1300, 100], [1300, 900], [700, 900], [700, 100]]);
  assert.deepEqual(kastHoeken(k, 35).slice(0, 2), [[1335, 100], [1335, 900]]);
});

test("cm", () => {
  assert.deepEqual([600, 1275, 83, 450.04].map(cm), ["60", "127,5", "8,3", "45"]);
});

test("maakKeukenkaart: rijen van links naar rechts, nummers en maten in de tekening", () => {
  const p = leesPlattegrond(fixture)!;
  const kaart = maakKeukenkaart(p, {
    "ASL-44460978-NL": "Onderkast voor kookplaat met geïntegreerde afzuiging en lades",
    "ASL-42467242-NL": "Vaatwasser met 2 ladefronten",
  });
  assert.deepEqual(kaart.aantallen, { onder: 6, hoog: 2, boven: 2 });
  assert.equal(kaart.werkbladAfgeleid, true);
  assert.equal(kaart.rijen.length, 4);
  // De langste rij eerst: 2,80 m tegen de linkermuur.
  assert.deepEqual(kaart.rijen[0].laag.map((i) => [i.breedte, i.kenmerken.join()]), [
    [800, ""],
    [600, "vaatwasser"],
    [800, "kookplaat met afzuiging"],
    [600, ""],
  ]);
  assert.deepEqual(kaart.rijen[1].laag.map((i) => [i.breedte, i.soort]), [[600, "hoog"], [600, "hoog"]]);
  assert.ok(kaart.rijen.every((r) => [...r.laag, ...r.boven].every((i) => i.ruimteErvoor === 0)));

  const [x, y, b, h] = kaart.viewBox;
  assert.ok(b > 0 && h > 0);
  const teksten = kaart.vormen.filter((v) => v.t === "tekst");
  assert.deepEqual(teksten.filter((v) => v.k === "nummer").map((v) => v.s), ["1", "2", "3", "4"]);
  assert.ok(teksten.some((v) => v.k === "maat" && v.s === "60 VW"));
  // Elke kast met een maat valt binnen de uitsnede.
  for (const v of teksten.filter((v) => v.k === "maat")) {
    assert.ok(v.c[0] > x && v.c[0] < x + b && v.c[1] > y && v.c[1] < y + h, v.s);
  }
  // 6 onderkasten onder een afgeleid werkblad, 4 muren, 1 schaalbalk.
  assert.equal(kaart.vormen.filter((v) => v.t === "vlak" && v.k === "werkblad").length, 6);
  assert.equal(kaart.vormen.filter((v) => v.t === "lijn" && v.k === "muur").length, 4);
  assert.equal(kaart.vormen.filter((v) => v.t === "lijn" && v.k === "schaal").length, 1);
});

test("maakKeukenkaart: ruimte tussen kasten, passtuk in de rij, los dekpaneel is geen rij", () => {
  const kaart = maakKeukenkaart({
    versie: 1,
    muren: [],
    openingen: [],
    werkbladen: [],
    kasten: [
      kast({ id: "a", x: 300, b: 600, h: 2200 }),
      kast({ id: "f", x: 625, b: 50, onderdelen: { fillerPiece: "SCP-x" } }),
      kast({ id: "b", x: 1250, b: 400 }),
      kast({ id: "paneel", x: 5000, y: 900, b: 12, d: 130 }),
    ],
  });
  assert.equal(kaart.rijen.length, 1);
  assert.deepEqual(kaart.rijen[0].laag.map((i) => [i.soort, i.breedte, i.ruimteErvoor]), [
    ["hoog", 600, 0],
    ["passtuk", 50, 0],
    ["onder", 400, 400],
  ]);
});

test("apparaatNamen: uit de artikelcache; de spoelbak uit zijn id", () => {
  const p = leesPlattegrond(
    bestand({
      furnitures: [
        ruweKast("A", 0, 0, 0, 0, { width: 600, depth: 600, dishWasher: { dbId: "ART-70548063-NL" }, fillerPiece: { dbId: "SCP-paneel" } }),
        ruweKast("B", 600, 0, 0, 0, {
          width: 600,
          depth: 600,
          sink: { dbId: "SCP-1904_kilsviken_sink.bm3-32743-worktopGroup-sinkMounting-NL" },
          tap: { dbId: "ART-onbekend-NL" },
        }),
      ],
    })
  )!;
  assert.deepEqual(
    apparaatNamen(p, { "ART-70548063-NL": { naam: "KALLBODA", omschrijving: "inbouwvaatwasser, IKEA 700", maat: "60 cm" } }),
    ["KALLBODA inbouwvaatwasser 60 cm", "KILSVIKEN spoelbak"]
  );
});
