// Dagtarief € 610 met plafond, en wanneer een link-prijs direct getoond wordt. Draaien: `npm test`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { TARIEVEN_DAGENMODEL, TARIEVEN_DAGENMODEL_610 } from "./__fixtures__/tarieven-dagenmodel.ts";
import { berekenPrijsUitTelling, metMargeDagen, pakketPrijsIncl, type KeukenTelling } from "./rekenen.ts";
import { binnenPrijsgebied, prijsbronUitTarieven, prijsTonenBijLink } from "./prijs-weergave.ts";

test("pakketPrijsIncl: € 610 per dag, 4 dagen afgetopt op € 2.975", () => {
  const b = TARIEVEN_DAGENMODEL_610.basis;
  const reeks = [2.5, 3, 3.5, 4, 4.5, 5, 5.5].map((d) => pakketPrijsIncl(d, b));
  assert.deepEqual(reeks, [1925, 2275, 2675, 2975, 3395, 3775, 4125]);
});

test("pakketPrijsIncl: zonder plafond gelijk aan het oude dagenmodel", () => {
  const b = TARIEVEN_DAGENMODEL.basis;
  assert.deepEqual([2.5, 3, 3.5, 4, 5].map((d) => pakketPrijsIncl(d, b)), [1775, 2095, 2475, 2775, 3475]);
});

test("pakketPrijsIncl: een plafond boven de berekende prijs verandert niets", () => {
  const b = { ...TARIEVEN_DAGENMODEL_610.basis, prijs_plafond: { "3": 2500 } };
  assert.equal(pakketPrijsIncl(3, b), 2275);
});

const telling = (over: Partial<KeukenTelling> = {}): KeukenTelling =>
  ({
    onderkasten: 6, bovenkasten: 4, hoge_kasten: 2, lade_elementen: 10, zijwanden: 5, plint_meter: 5, werkblad_meter: 3,
    koppeling: 1, uitsparing_spoelbak: 0, uitsparing_kookplaat: 0, spoelbak_kraan: 1, kraanboring: 0, inductie: 1,
    gaskookplaat: 0, afzuigkap: 1, oven: 1, magnetron: 0, vaatwasser: 1, koelkast_vriezer: 1, binneninrichting: 1,
    onderkast_verlichting: 0, lichtlijst_meter: 0, spatwand_meter: 0, scheve_muren: 0, sloop: 0, afvoer_leidingwerk: 0,
    eiland: 0, vertrouwen: "hoog", aannames: ["Lichtlijst, sloop, scheve muren, kraanboring en afvoer/leidingwerk: niet af te leiden uit de planner, op 0"],
    ...over,
  }) as KeukenTelling;

test("Schakel 2 met € 610: 12 kasten = 4 dagen = € 2.975, Montageklaar € 2.275", () => {
  const p = berekenPrijsUitTelling(telling(), TARIEVEN_DAGENMODEL_610);
  assert.equal(p.compleet.dagen, 4);
  assert.equal(p.compleet.incl, 2975);
  assert.equal(p.montageklaar.incl, 2275);
});

test("prijsbron met € 610: Montageklaar-banden volgen het plafond", () => {
  const bron = prijsbronUitTarieven("t", TARIEVEN_DAGENMODEL_610);
  assert.deepEqual(bron.montageklaarBanden["15+"], { laag: 2275, hoog: 2975 });
  assert.deepEqual(bron.montageklaarBanden["8-14"], { laag: 1575, hoog: 2275 });
});

test("prijsTonenBijLink: schoon ontwerp, prijs zonder marge", () => {
  assert.deepEqual(prijsTonenBijLink(telling(), "maatwerk_laminaat"), { ok: true, extraDagen: 0, redenen: [] });
  assert.equal(prijsTonenBijLink(telling(), "steen").extraDagen, 0);
  assert.equal(prijsTonenBijLink(telling(), "laminaat_op_locatie").ok, true);
});

test("prijsTonenBijLink: twijfel en eiland geven elk +1 dag", () => {
  const marge = (t: KeukenTelling) => prijsTonenBijLink(t, "geen").extraDagen;
  assert.equal(marge(telling({ aannames: ["Niet herkend, controleren: messenrek (804.332.07)"] })), 1);
  assert.equal(marge(telling({ overgeslagen: [{ dbID: "EXT-1", reden: "ongeprijsd maatwerk" }] })), 1);
  assert.equal(marge(telling({ aannames: ["Verankeringsframe voor kookeiland besteld, maar geen eiland in het ontwerp: te veel besteld?"] })), 1);
  assert.equal(marge(telling({ eiland: 1 })), 1);
  assert.equal(marge(telling({ eiland: 1, aannames: ["Niet herkend, controleren: led-spot (105.286.28)"] })), 2);
});

test("prijsTonenBijLink: geen prijs bij onvolledige lezing of maatwerkblad", () => {
  const ok = (t: KeukenTelling, w: Parameters<typeof prijsTonenBijLink>[1] = "geen") => prijsTonenBijLink(t, w).ok;
  assert.equal(ok(telling({ vertrouwen: "gemiddeld" })), false);
  assert.equal(ok(telling({ aannames: ["Geen productgegevens voor 85 artikel(en) (…): niet meegeteld"] })), false);
  assert.equal(ok(telling(), "hout"), false);
  assert.equal(ok(telling(), "overig"), false);
});

test("metMargeDagen: 4 dagen + 1 = 5 dagen, Montageklaar schuift mee", () => {
  const p = metMargeDagen(berekenPrijsUitTelling(telling(), TARIEVEN_DAGENMODEL_610), 1, TARIEVEN_DAGENMODEL_610);
  assert.equal(p.compleet.dagen, 5);
  assert.equal(p.compleet.incl, 3775);
  assert.equal(p.montageklaar.incl, 2975);
  assert.match(p.aannames.at(-1)!, /^Marge: \+1 dag/);
  const zonder = berekenPrijsUitTelling(telling(), TARIEVEN_DAGENMODEL_610);
  assert.equal(metMargeDagen(zonder, 0, TARIEVEN_DAGENMODEL_610), zonder);
});

test("binnenPrijsgebied: Gooi, Utrecht, Amsterdam ja; Den Haag, Eindhoven nee; leeg telt als binnen", () => {
  for (const pc of ["1231 AB", "1012AB", "3511 AA", "3811 CD", "2011 AA", "1315 KL"]) assert.equal(binnenPrijsgebied(pc), true, pc);
  for (const pc of ["2511 AA", "5611 AB", "3011 AA", "6811 AA", "9711 AA"]) assert.equal(binnenPrijsgebied(pc), false, pc);
  assert.equal(binnenPrijsgebied(""), true);
  assert.equal(binnenPrijsgebied("12"), true);
});
