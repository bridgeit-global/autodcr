import type { SupabaseClient } from "@supabase/supabase-js";

export type PlotDropdownLevel = "region" | "zone" | "ward" | "village" | "survey";

export type PlotDropdownOptionQuery = {
  level: PlotDropdownLevel;
  region?: string;
  zone?: string;
  ward?: string;
  plotBelongsTo?: string;
  villageName?: string;
};

/**
 * Load one Save Plot dropdown list from public.plot_dropdown_mapping.
 * Returns null when the database function is unavailable.
 */
export async function fetchPlotDropdownOptions(
  supabase: SupabaseClient,
  query: PlotDropdownOptionQuery
): Promise<string[] | null> {
  try {
    const { data, error } = await supabase.rpc("get_plot_dropdown_options", {
      p_level: query.level,
      p_region: query.region || null,
      p_zone: query.zone || null,
      p_ward: query.ward || null,
      p_plot_belongs_to: query.plotBelongsTo || null,
      p_village_name: query.villageName || null,
    });
    if (error || !Array.isArray(data)) return null;
    return data.map((value) => String(value)).filter((value) => value.trim() !== "");
  } catch {
    return null;
  }
}

export type PlotWardOffice = {
  ward: string;
  region: string;
  zone: string;
  building_proposal_office_id: string;
  fire_consultant_office_id: string;
};

export type PlotWardOfficeMap = Record<string, PlotWardOffice>;

let wardOfficeCache: PlotWardOfficeMap | null = null;

export function getCachedPlotWardOffices(): PlotWardOfficeMap | null {
  return wardOfficeCache;
}

export async function fetchPlotWardOffices(
  supabase: SupabaseClient
): Promise<PlotWardOfficeMap | null> {
  try {
    const { data, error } = await supabase
      .from("plot_ward_offices")
      .select(
        "ward, region, zone, building_proposal_office_id, fire_consultant_office_id"
      );
    if (error || !data?.length) return null;

    const map: PlotWardOfficeMap = {};
    for (const row of data as PlotWardOffice[]) {
      const ward = row.ward?.trim();
      if (!ward) continue;
      map[ward] = {
        ward,
        region: row.region?.trim() ?? "",
        zone: row.zone?.trim() ?? "",
        building_proposal_office_id: row.building_proposal_office_id?.trim() ?? "",
        fire_consultant_office_id: row.fire_consultant_office_id?.trim() ?? "",
      };
      const code = ward.replace(/\s+ward\s*$/i, "").toUpperCase();
      map[code] = map[ward];
    }
    wardOfficeCache = map;
    return map;
  } catch {
    return null;
  }
}

export function lookupPlotWardOffice(
  ward: string | undefined,
  offices?: PlotWardOfficeMap | null
): PlotWardOffice | undefined {
  const map = offices ?? wardOfficeCache;
  if (!map || !ward) return undefined;
  const trimmed = ward.trim();
  if (map[trimmed]) return map[trimmed];
  const withSuffix = /\bward\b/i.test(trimmed) ? trimmed : `${trimmed} Ward`;
  if (map[withSuffix]) return map[withSuffix];
  return map[trimmed.replace(/\s+ward\s*$/i, "").toUpperCase()];
}
