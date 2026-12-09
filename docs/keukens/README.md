# Keukenkaart (/admin/keukens)

De keuken van een aanvraag bekijken zonder de IKEA-planner te openen: een
bovenaanzicht, de kastrijen als regel, de apparaten en de telling.

## Waar de tekening vandaan komt

`project.bmProjURL` (staat in elke snapshot) wijst naar een `.BMPROJ` op de
publieke S3-bucket van HomeByMe. Dat is gewone JSON, 250 tot 550 kB, zonder
token op te halen. Erin staan:

- `core.buildingDocument.buildings[].levels[]`: `walls` (muren), `bays` (deuren
  en ramen) en `furnitures` (elke kast, plus wat de klant zelf in de ruimte zette)
- `linkedStacks[].linkedApps[].data.linears.worktops`: de werkbladen

IKEA bewaart geen voorbeeldplaatje (`project.image` is altijd leeg).

## Onderdelen

| Bestand | Wat |
| --- | --- |
| `src/lib/ikea-planner/plattegrond.ts` | Puur. `.BMPROJ` → `PlattegrondData` (ongeveer 2 kB per keuken) |
| `src/lib/ikea-planner/keukenkaart.ts` | Puur. `PlattegrondData` → vormen voor de SVG, rijen, apparaten |
| `src/lib/ikea-planner/plattegrond-opslag.ts` | Ophalen en bewaren in `planner_plattegronden` (0021) |
| `src/app/admin/keukens/` | De pagina, de kaart en de acties |

De plattegrond wordt opgehaald aan het eind van `verwerkPlannerLink`, dus bij
elke aanvraag met een link. Leads uit `/admin/offerte` en aanvragen van vóór 0021
haalt de pagina zelf op (hooguit 3 per paginalading) of via de knop bovenaan.
Een mislukte poging krijgt ook een rij, zodat de pagina niet blijft proberen;
"Tekening opnieuw ophalen" voegt een nieuwe rij toe.

## Assen

Millimeters, x naar rechts, y naar achteren (SVG spiegelt y). Een kast heeft zijn
oorsprong in het midden. Lokaal +y is de achterkant, lokaal +x is rechts als je
voor de kast staat. `transfo` is een 4x4 kolom-matrix: `[0,1]` lokale x-as,
`[4,5]` lokale y-as, `[12,13,14]` positie (14 = hoogte boven de vloer).

## Wat je moet weten

- Het projectbestand is het ontwerp zoals het nu is. Is het na de telling nog
  opgeslagen (`bestand_gewijzigd_op` later dan `datum_opgeslagen` van de
  snapshot), dan staat dat op de kaart: tekening en telling kunnen dan verschillen.
- De werkbladcontour staat alleen in het bestand bij een met de hand getekend
  blad. Anders volgt de tekening de onderkasten onder het blad, en zie je een
  overstek of bar niet.
- Een nis zonder gekozen apparaat (vaatwasser, kookplaat) herkent de kaart aan
  de omschrijving van de positie in `ikea_artikelen`.
- `MSC-`objecten zijn dingen die de klant zelf in de ruimte zette. Groot = een
  obstakel (koof, leiding), klein = een punt op de wand. Het bestand zegt niet
  wat zo'n punt is.
- Fronten, grepen, lade-indeling en hoogtes staan niet op de kaart.

## Fixture

`__fixtures__/projectbestand-36FDA15A.json` is het eigen testontwerp, ingekort
tot de velden die `leesPlattegrond` leest. Geen klantontwerpen in git.
