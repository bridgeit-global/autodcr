import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

type Mapping = Record<string, Record<string, string[]>>;

type MappingRow = {
  id: number;
  ward: string;
  village_name: string;
  survey_number: string | null;
};

const PAGE_SIZE = 1000;

/**
 * Ward → village/TPS → survey numbers, built from public.plot_dropdown_mapping.
 * Used by document autofill to match village names and infer villages from CS/CTS numbers.
 */
export async function GET() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!supabaseUrl || !serviceKey) {
    return NextResponse.json(
      { error: "Supabase is not configured", mapping: null },
      { status: 500 }
    );
  }

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { count, error: countError } = await supabase
    .from("plot_dropdown_mapping")
    .select("id", { count: "exact" })
    .limit(1);

  if (countError) {
    return NextResponse.json(
      { error: countError.message, mapping: null },
      { status: 500 }
    );
  }

  const total = count ?? 0;
  const pages = Math.ceil(total / PAGE_SIZE);
  const requests = Array.from({ length: pages }, (_, page) =>
    supabase
      .from("plot_dropdown_mapping")
      .select("id, ward, village_name, survey_number")
      .order("id", { ascending: true })
      .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1)
  );

  const results = await Promise.all(requests);
  const rows: MappingRow[] = [];
  for (const result of results) {
    if (result.error) {
      return NextResponse.json(
        { error: result.error.message, mapping: null },
        { status: 500 }
      );
    }
    rows.push(...((result.data ?? []) as MappingRow[]));
  }

  rows.sort((a, b) => a.id - b.id);

  const mapping: Mapping = {};
  for (const row of rows) {
    const ward = row.ward?.trim();
    const village = row.village_name?.trim();
    if (!ward || !village) continue;
    const villages = (mapping[ward] ??= {});
    const numbers = (villages[village] ??= []);
    if (row.survey_number != null && row.survey_number.trim() !== "") {
      numbers.push(row.survey_number);
    }
  }

  return NextResponse.json(
    { mapping },
    { headers: { "Cache-Control": "private, max-age=300" } }
  );
}
