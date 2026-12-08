-- 0021_tarieven_dagtarief_610.sql
-- Nieuwe tarievenset 'Dagenmodel 2026-12': zelfde dagenmodel als 0017, met:
--   dagtarief € 560 → € 610 excl. btw (+ € 50 per dag);
--   prijsplafond: 4 offertedagen hooguit € 2.975 incl. btw (onder de € 3.000-drempel,
--   berekend zou € 3.025 zijn). Geldt voor elk pakket met 4 dagen.
-- Prijzen incl. btw per offertedagen (afgerond op 25/75/95):
--   2,5 → 1.925 · 3 → 2.275 · 3,5 → 2.675 · 4 → 2.975 (plafond) · 4,5 → 3.395 · 5 → 3.775 · 5,5 → 4.125
-- Indicatiebanden opnieuw uit dezelfde dagen als 0017.
--
-- PAS TOEPASSEN NA DE DEPLOY van de code die basis.prijs_plafond kent: oude code
-- negeert het plafond en zou 4 dagen op € 3.025 zetten.
-- laadTarieven kiest de actieve rij met de nieuwste geldig_vanaf; 'Dagenmodel 2026-10'
-- blijft ongewijzigd staan (tarieven zijn onveranderlijk).
-- Terugdraaien: update montagebaas.tarieven set actief = false where label = 'Dagenmodel 2026-12';

begin;

insert into montagebaas.tarieven (label, regio, actief, waarden)
values (
  'Dagenmodel 2026-12',
  null,
  true,
  '{
    "basis": {
      "dagtarief_excl": 610,
      "effectieve_uren_dag": 7,
      "voorrij_excl": 45,
      "btw": 0.21,
      "vaste_minuten": 725,
      "buffer_dagen": 0.5,
      "minimum_dagen": 2.5,
      "montageklaar_min_dagen": 1,
      "prijs_eindigt_op": [25, 75, 95],
      "prijs_plafond": { "4": 2975 }
    },
    "minuten": {
      "onderkasten":    { "tijd": 50,   "asm": 0 },
      "bovenkasten":    { "tijd": 37.5, "asm": 0 },
      "hoge_kasten":    { "tijd": 62.5, "asm": 0 },
      "lade_elementen": { "tijd": 15,   "asm": 0 }
    },
    "toeslagen": {
      "sloop_incl": 995,
      "werkblad_zagen_incl": 350
    },
    "inbegrepen": ["apparaten", "spoelbak_kraan"],
    "indicatiebanden": {
      "klein":     { "kasten": "<8",   "laag": 1925, "hoog": 2675, "laag_dagen": 2.5, "hoog_dagen": 3.5 },
      "gemiddeld": { "kasten": "8-14", "laag": 2275, "hoog": 2975, "laag_dagen": 3, "hoog_dagen": 4 },
      "groot":     { "kasten": "15+",  "laag": 2975, "hoog": 3775, "laag_dagen": 4, "hoog_dagen": 5 }
    }
  }'::jsonb
);

commit;
