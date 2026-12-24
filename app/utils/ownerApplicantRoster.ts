import { supabase } from "@/app/utils/supabase";
import { personalIdentificationStorageFieldsFromRecord } from "@/app/utils/applicantRecordFields";
import {
  applicantRosterHasOwner,
  ensureOwnerInApplicantRoster,
  sameUserId,
  type ApplicantLike,
  type OwnerApplicantMeta,
} from "@/app/utils/projectAccess";

function asApplicantLikeList(applicants: unknown[] | undefined): ApplicantLike[] {
  return Array.isArray(applicants) ? (applicants as ApplicantLike[]) : [];
}

function pickText(...values: Array<unknown>): string {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

function mapOwnerDirectoryRow(row: Record<string, unknown>): OwnerApplicantMeta {
  const userMeta =
    row.user_metadata && typeof row.user_metadata === "object"
      ? (row.user_metadata as Record<string, unknown>)
      : {};
  return {
    salutation: pickText(row.salutation, userMeta.salutation),
    first_name: pickText(row.first_name, userMeta.first_name),
    middle_name: pickText(row.middle_name, userMeta.middle_name),
    last_name: pickText(row.last_name, userMeta.last_name),
    email: pickText(row.email, userMeta.email),
    mobile: pickText(row.contact_number, userMeta.mobile),
    alternate_phone: pickText(row.contact_number, userMeta.alternate_phone, userMeta.mobile),
    address: pickText(row.address, userMeta.address),
    address_line1: pickText(row.address_line1, row.addressLine1, userMeta.address_line1),
    address_line2: pickText(row.address_line2, row.addressLine2, userMeta.address_line2),
    address_line3: pickText(row.address_line3, row.addressLine3, userMeta.address_line3),
    city: pickText(row.city, userMeta.city),
    pincode: pickText(row.pincode, row.pin_code, userMeta.pincode, userMeta.pin_code),
    pan_no: pickText(row.pan, userMeta.pan_no, userMeta.pan),
    pan: pickText(row.pan, userMeta.pan),
    ...personalIdentificationStorageFieldsFromRecord({ ...userMeta, ...row }),
    entity_type: pickText(row.entity_type, userMeta.entity_type),
    proprietorship_registration_no: pickText(
      userMeta.proprietorship_registration_no
    ),
    proprietorship_registration_date: pickText(
      userMeta.proprietorship_registration_date
    ),
    cin: pickText(userMeta.cin),
    roc_registration_date: pickText(userMeta.roc_registration_date),
    llpin: pickText(userMeta.llpin),
    llp_incorporation_date: pickText(userMeta.llp_incorporation_date),
    firm_registration_no: pickText(userMeta.firm_registration_no),
    partnership_registration_date: pickText(userMeta.partnership_registration_date),
    trust_registration_no: pickText(userMeta.trust_registration_no),
    trust_registration_date: pickText(userMeta.trust_registration_date),
    govt_registration_no: pickText(userMeta.govt_registration_no),
    govt_registration_date: pickText(userMeta.govt_registration_date),
    letterhead_url: pickText(userMeta.letterhead_url, userMeta.letterheadUrl),
    letterheadUrl: pickText(userMeta.letterhead_url, userMeta.letterheadUrl),
  };
}

/** Load owner/developer profile from the directory RPC for roster seeding. */
export async function fetchOwnerApplicantMeta(
  ownerUserId: string
): Promise<OwnerApplicantMeta | null> {
  const id = ownerUserId.trim();
  if (!id) return null;

  const loadByRole = async (role: string) => {
    const { data, error } = await supabase.rpc("get_owners", { p_role: role });
    if (error || !data) return null;
    return (data as Record<string, unknown>[]).find(
      (entry) => pickText(entry.user_id) === id
    );
  };

  let row = await loadByRole("owner");
  let principalRole: "Owner" | "Developer" = "Owner";
  if (!row) {
    row = await loadByRole("developer");
    if (row) principalRole = "Developer";
  }
  if (!row) return null;

  let meta = mapOwnerDirectoryRow(row);
  meta = { ...meta, role: principalRole };

  // Directory RPC may omit city/pincode/address lines and PII identity extras.
  if (
    !meta.city ||
    !meta.pincode ||
    !meta.address_line1 ||
    !meta.aadhaar_no ||
    !meta.date_of_birth ||
    !meta.occupation ||
    !meta.residential_address_line1
  ) {
    try {
      const res = await fetch("/api/get-user-metadata", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          user_id: id,
          email: meta.email || pickText(row.email),
        }),
      });
      if (res.ok) {
        const payload = (await res.json()) as { metadata?: Record<string, unknown> };
        const userMeta = payload.metadata || {};
        const roleFromMeta = String(userMeta.role || "").trim();
        if (roleFromMeta === "Developer") principalRole = "Developer";
        meta = {
          ...meta,
          ...mapOwnerDirectoryRow({ ...row, user_metadata: userMeta }),
          role: principalRole,
        };
      }
    } catch {
      /* keep RPC-only meta */
    }
  }
  return meta;
}

/** Add projects.user_id as Owner/Developer on the roster when absent (fetches profile if needed). */
export async function ensureProjectOwnerOnRoster(
  roster: { applicants?: unknown[] },
  ownerUserId: string,
  opts?: { fallbackMeta?: OwnerApplicantMeta | null; sessionUserId?: string | null }
): Promise<{ applicants: unknown[] }> {
  const applicants = asApplicantLikeList(roster.applicants);
  if (applicantRosterHasOwner(applicants)) {
    return { applicants: [...(roster.applicants ?? [])] };
  }
  const id = ownerUserId.trim();
  if (!id) return { applicants: roster.applicants ?? [] };

  let meta = opts?.fallbackMeta ?? null;
  if (!meta && opts?.sessionUserId && sameUserId(opts.sessionUserId, id)) {
    meta = opts.fallbackMeta ?? null;
  }
  if (!meta) {
    meta = await fetchOwnerApplicantMeta(id);
  }
  return ensureOwnerInApplicantRoster(roster, id, meta);
}
