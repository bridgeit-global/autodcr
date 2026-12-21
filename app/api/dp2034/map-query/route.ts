import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { fetchPlotDropdownOptions } from "@/app/utils/plotDropdownMapping";

type QueryType = "tps" | "fp";

function sortFpLike(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
}

/**
 * TPS names and FP numbers from `plot_dropdown_mapping` in Supabase.
 *
 * - type=tps: TPS_NAME labels for WARD
 * - type=fp: FP_NO list for WARD + TPS_NAME
 */
export async function GET(request: NextRequest) {
  const type = request.nextUrl.searchParams.get("type") as QueryType | null;
  const wardParam = request.nextUrl.searchParams.get("ward")?.trim();

  if (!wardParam || (type !== "tps" && type !== "fp")) {
    return NextResponse.json({ error: "Missing or invalid type/ward", values: [] }, { status: 400 });
  }

  const tps = request.nextUrl.searchParams.get("tps")?.trim() ?? "";
  if (type === "fp" && !tps) {
    return NextResponse.json({ error: "Missing tps for type=fp", values: [] }, { status: 400 });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!supabaseUrl || !serviceKey) {
    return NextResponse.json({ error: "Supabase is not configured", values: [] }, { status: 500 });
  }

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const fromDatabase = await fetchPlotDropdownOptions(
    supabase,
    type === "tps"
      ? { level: "village", ward: wardParam, plotBelongsTo: "F.P.No" }
      : {
          level: "survey",
          ward: wardParam,
          plotBelongsTo: "F.P.No",
          villageName: tps,
        }
  );

  if (!fromDatabase) {
    return NextResponse.json(
      { error: "Could not load plot dropdown mapping", values: [] },
      { status: 500 }
    );
  }

  return NextResponse.json({ values: [...fromDatabase].sort(sortFpLike) });
}
