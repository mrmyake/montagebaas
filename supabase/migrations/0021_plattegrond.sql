-- 0021_plattegrond.sql
-- Keukenkaart in /admin/keukens: de plattegrond van een planner-ontwerp, zodat
-- Ilja de keuken van een aanvraag ziet zonder de IKEA-planner te openen.
-- Alleen toevoegen, niets verwijderen.
--
-- planner_plattegronden: per ophaalpoging de ingekorte inhoud van het
-- projectbestand (project.bmProjURL, een .BMPROJ op S3): muren, openingen, de
-- plaatsing en maten van elke kast en de werkbladen. Ongeveer 2 kB per keuken.
--
-- Bewust een eigen tabel en geen kolom op planner_snapshots:
--  - een snapshot is onveranderlijk, en bestaande snapshots moeten achteraf een
--    plattegrond kunnen krijgen;
--  - het projectbestand is het ontwerp zoals het NU is. bestand_gewijzigd_op
--    (Last-Modified) laat zien of het ontwerp na de telling nog is aangepast.
-- Gekoppeld op ontwerp_uuid; de nieuwste rij per ontwerp telt. Onveranderlijk:
-- alleen insert ("opnieuw ophalen" voegt een rij toe).

create table montagebaas.planner_plattegronden (
  id                    bigserial primary key,
  ontwerp_uuid          text not null,              -- genormaliseerd, hoofdletters (zoals planner_snapshots)
  opgehaald_op          timestamptz not null default now(),
  status                text not null check (status in ('ok', 'fout')),
  fout_detail           text,                       -- technische reden, alleen intern
  bestand_gewijzigd_op  timestamptz,                -- Last-Modified van het .BMPROJ
  plattegrond           jsonb                       -- PlattegrondData (src/lib/ikea-planner/plattegrond.ts)
);

create index planner_plattegronden_uuid_idx
  on montagebaas.planner_plattegronden (ontwerp_uuid, opgehaald_op desc);

revoke all on montagebaas.planner_plattegronden from anon, authenticated;
grant select, insert on montagebaas.planner_plattegronden to service_role;
grant usage on sequence montagebaas.planner_plattegronden_id_seq to service_role;
alter table montagebaas.planner_plattegronden enable row level security;
