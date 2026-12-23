/**
 * Personal Identification Information values from the linked user's raw_user_meta_data.
 */

type Fields = Record<string, string | undefined>;

function text(value: unknown): string {
  return typeof value === "string" || typeof value === "number"
    ? String(value).replace(/\r\n?/g, "\n").trim()
    : "";
}

function firstText(meta: Record<string, unknown> | null | undefined, keys: string[]): string {
  if (!meta) return "";
  for (const key of keys) {
    const value = text(meta[key]);
    if (value) return value;
  }
  return "";
}

export function formatPersonalIdentificationDateOfBirth(value: string): string {
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
  return value;
}

function fieldValue(fields: Fields, token: string): string {
  return text(fields[`{{${token}}}`] ?? fields[token]);
}

function joinLines(lines: string[]): string {
  return lines.map((line) => line.trim()).filter(Boolean).join("\n");
}

export function isPersonalIdentificationHtml(html: string | null | undefined): boolean {
  return Boolean(
    html?.includes("PERSONAL IDENTIFICATION INFORMATION") && html.includes('class="photo-box"')
  );
}

/** Map Aadhaar, date of birth, occupation, office address, and residential address. */
export function applyPersonalIdentificationMetadata(
  fields: Fields,
  meta: Record<string, unknown> | null | undefined
): Fields {
  const next: Fields = { ...fields };
  const set = (token: string, value: string) => {
    next[`{{${token}}}`] = value;
    next[token] = value;
  };

  set("AADHAR", firstText(meta, ["aadhaar_no", "aadhar_no", "aadhaarNo"]));
  set(
    "DATE_OF_BIRTH",
    formatPersonalIdentificationDateOfBirth(firstText(meta, ["date_of_birth", "dateOfBirth", "dob"]))
  );
  set("OCCUPATION", firstText(meta, ["occupation"]));

  const officeLines = joinLines([
    firstText(meta, ["address_line1", "addressLine1"]) || fieldValue(fields, "OWNER_ADDRESS_LINE_1"),
    firstText(meta, ["address_line2", "addressLine2"]) || fieldValue(fields, "OWNER_ADDRESS_LINE_2"),
    firstText(meta, ["address_line3", "addressLine3"]) || fieldValue(fields, "OWNER_ADDRESS_LINE_3"),
  ]);
  set("OFFICE_ADDRESS", officeLines || firstText(meta, ["office_address", "officeAddress"]));

  const residentialLines = joinLines([
    firstText(meta, ["residential_address_line1", "residentialAddressLine1"]),
    firstText(meta, ["residential_address_line2", "residentialAddressLine2"]),
    firstText(meta, ["residential_address_line3", "residentialAddressLine3"]),
  ]);
  set(
    "RESIDENTIAL_ADDRESS",
    residentialLines || firstText(meta, ["residential_address", "residentialAddress"])
  );

  return next;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Write PII values into HTML, including blank values, and keep address line breaks. */
export function renderPersonalIdentificationFields(html: string, fields: Fields): string {
  if (!isPersonalIdentificationHtml(html)) return html;
  let out = html;
  for (const token of [
    "AADHAR",
    "DATE_OF_BIRTH",
    "OCCUPATION",
    "OFFICE_ADDRESS",
    "RESIDENTIAL_ADDRESS",
  ]) {
    const value = fieldValue(fields, token);
    const rendered = escapeHtml(value).replace(/\n/g, "<br>");
    const wrapped = new RegExp(
      `<span\\b[^>]*data-letter-token=["']${token}["'][^>]*>\\s*\\{\\{${token}\\}\\}\\s*</span>`,
      "g"
    );
    out = out.replace(wrapped, rendered);
    out = out.split(`{{${token}}}`).join(rendered);
  }
  return out;
}
