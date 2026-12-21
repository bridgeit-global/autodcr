/**
 * Upload Save Plot dropdown mapping to Supabase.
 *
 *   node scripts/seed-plot-dropdown-mapping.mjs
 *
 * Requires NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local.
 * Apply migration 20261221130000_plot_dropdown_and_ward_office_mapping.sql first.
 *
 * Reads plot_dropdown_mapping.csv:
 * id, region, zone, ward, plot_belongs_to, village_name, survey_number
 */

import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const BATCH_SIZE = 500;

function loadEnvLocal() {
  const raw = readFileSync(join(ROOT, ".env.local"), "utf8");
  for (const line of raw.split("\n")) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!match) continue;
    const value = match[2].replace(/^["']|["']$/g, "");
    if (!process.env[match[1]]) process.env[match[1]] = value;
  }
}

try {
  loadEnvLocal();
} catch {
  // .env.local optional when vars are already exported
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      quoted = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (ch !== "\r") {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
if (!url || !serviceKey) {
  console.error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.");
  process.exit(1);
}

const csvPath = join(ROOT, "plot_dropdown_mapping.csv");
const parsed = parseCsv(readFileSync(csvPath, "utf8"));
const header = parsed[0] ?? [];
const expected = [
  "id",
  "region",
  "zone",
  "ward",
  "plot_belongs_to",
  "village_name",
  "survey_number",
];
if (header.join(",") !== expected.join(",")) {
  console.error(`Unexpected CSV header: ${header.join(",")}`);
  process.exit(1);
}

const rows = parsed.slice(1).filter((row) => row.some((value) => value !== "")).map((row) => {
  const survey = (row[6] ?? "").trim();
  return {
    id: Number(row[0]),
    region: row[1],
    zone: row[2],
    ward: row[3],
    plot_belongs_to: row[4],
    village_name: row[5],
    survey_number: survey === "" ? null : row[6],
  };
});

if (rows.some((row) => !Number.isInteger(row.id))) {
  console.error("CSV contains a non-integer id.");
  process.exit(1);
}

console.log(`Prepared ${rows.length} mapping rows from plot_dropdown_mapping.csv`);

const supabase = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const { error: tableError } = await supabase
  .from("plot_dropdown_mapping")
  .select("id")
  .limit(1);
if (tableError) {
  console.error(
    "plot_dropdown_mapping is not available. Apply supabase/migrations/20261221130000_plot_dropdown_and_ward_office_mapping.sql first.",
    tableError.message
  );
  process.exit(1);
}

let uploaded = 0;
for (let i = 0; i < rows.length; i += BATCH_SIZE) {
  const batch = rows.slice(i, i + BATCH_SIZE);
  const { error } = await supabase.from("plot_dropdown_mapping").upsert(batch, {
    onConflict: "id",
  });
  if (error) {
    console.error(`Upsert failed at batch ${i / BATCH_SIZE + 1}:`, error.message);
    process.exit(1);
  }
  uploaded += batch.length;
  if ((i / BATCH_SIZE) % 20 === 0) {
    console.log(`Uploaded ${uploaded}/${rows.length}`);
  }
}

const { count, error: countError } = await supabase
  .from("plot_dropdown_mapping")
  .select("id", { count: "exact", head: true });
if (countError) {
  console.error("Could not count uploaded rows:", countError.message);
  process.exit(1);
}

const { count: wardCount, error: wardError } = await supabase
  .from("plot_ward_offices")
  .select("ward", { count: "exact", head: true });

console.log(`Uploaded ${uploaded} rows. plot_dropdown_mapping now has ${count} rows.`);
if (wardError) {
  console.error("Could not count plot_ward_offices:", wardError.message);
} else {
  console.log(`plot_ward_offices has ${wardCount} rows.`);
}
