"use server";

import { revalidatePath } from "next/cache";
import { supabaseAdmin } from "@/lib/supabase";
import { verifieerAdminSessie } from "@/lib/admin-auth";
import { bewaarPlattegrond, vulPlattegrondenAan } from "@/lib/ikea-planner/plattegrond-opslag";

/** Per klik hooguit zoveel ontwerpen: elk kost ~1 s, bij een trage S3 tot ~17 s. */
const AANVULLEN_PER_KLIK = 15;

/**
 * Haalt de plattegrond van één ontwerp opnieuw op (de klant heeft het ontwerp
 * aangepast, of de vorige poging mislukte). De URL van het projectbestand komt
 * uit de laatst gelezen snapshot, niet van de client.
 */
export async function haalPlattegrondOpnieuw(ontwerpUuid: string): Promise<void> {
  await verifieerAdminSessie();
  if (!/^[0-9A-F-]{36}$/.test(ontwerpUuid)) return;

  const { data } = await supabaseAdmin()
    .from("planner_snapshots")
    .select("bm:project->>bmProjURL")
    .eq("ontwerp_uuid", ontwerpUuid)
    .eq("status", "ok")
    .order("opgehaald_op", { ascending: false })
    .limit(1)
    .returns<{ bm: string | null }[]>();
  await bewaarPlattegrond(ontwerpUuid, data?.[0]?.bm ?? null);
  revalidatePath("/admin/keukens");
}

/** Vult plattegronden aan voor aanvragen die er nog geen hebben. */
export async function vulOntbrekendeAan(): Promise<void> {
  await verifieerAdminSessie();
  await vulPlattegrondenAan(AANVULLEN_PER_KLIK);
  revalidatePath("/admin/keukens");
}
