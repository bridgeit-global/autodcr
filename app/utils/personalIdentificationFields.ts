/**
 * Personal Identification Information values from the owner applicant_details row.
 */

import {
  officeAddressFromApplicantRecord,
  personalIdentificationStorageFieldsFromRecord,
  residentialAddressFromApplicantRecord,
} from "@/app/utils/applicantRecordFields";

type Fields = Record<string, string | undefined>;

function text(value: unknown): string {
  return typeof value === "string" || typeof value === "number"
    ? String(value).replace(/\r\n?/g, "\n").trim()
    : "";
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

function pickOwnerApplicantRecord(
  applicants: unknown
): Record<string, unknown> | null {
  if (!Array.isArray(applicants)) return null;
  const row = applicants.find((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return false;
    const type = String(
      (item as Record<string, unknown>).applicantType ??
        (item as Record<string, unknown>).applicant_type ??
        ""
    ).toLowerCase();
    return type.includes("owner") || type.includes("developer");
  });
  return row && typeof row === "object" ? (row as Record<string, unknown>) : null;
}

export function ownerApplicantRecordFromDetails(
  applicantDetails: unknown
): Record<string, unknown> | null {
  if (!applicantDetails || typeof applicantDetails !== "object") return null;
  if (Array.isArray(applicantDetails)) return pickOwnerApplicantRecord(applicantDetails);
  return pickOwnerApplicantRecord(
    (applicantDetails as { applicants?: unknown }).applicants
  );
}

/** Map Aadhaar, date of birth, occupation, office address, and residential address from the owner roster row. */
export function applyPersonalIdentificationFromApplicant(
  fields: Fields,
  applicant: Record<string, unknown> | null | undefined
): Fields {
  const next: Fields = { ...fields };
  const set = (token: string, value: string) => {
    next[`{{${token}}}`] = value;
    next[token] = value;
  };
  const identity = personalIdentificationStorageFieldsFromRecord(applicant);

  set("AADHAR", identity.aadhaar_no || "");
  set(
    "DATE_OF_BIRTH",
    formatPersonalIdentificationDateOfBirth(identity.date_of_birth || "")
  );
  set("OCCUPATION", identity.occupation || "");
  set(
    "OFFICE_ADDRESS",
    officeAddressFromApplicantRecord(applicant) ||
      joinLines([
        fieldValue(fields, "OWNER_ADDRESS_LINE_1"),
        fieldValue(fields, "OWNER_ADDRESS_LINE_2"),
        fieldValue(fields, "OWNER_ADDRESS_LINE_3"),
      ])
  );
  set("RESIDENTIAL_ADDRESS", residentialAddressFromApplicantRecord(applicant));

  return next;
}

/** @deprecated Use applyPersonalIdentificationFromApplicant. */
export function applyPersonalIdentificationMetadata(
  fields: Fields,
  applicant: Record<string, unknown> | null | undefined
): Fields {
  return applyPersonalIdentificationFromApplicant(fields, applicant);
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
