import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import {
  getOwnerRegistrationNumberFromMetadata,
  OWNER_REGISTRATION_META_BY_TYPE,
} from "@/app/utils/ownerRegistrationShared";
import { isNocasSurveyorType } from "@/app/utils/nocasSurveyorType";
import { getSupabasePublicUrl } from "@/app/utils/supabaseEnv";

type AddressFields = {
  address_line1: string;
  address_line2: string;
  address_line3: string;
  city: string;
  pincode: string;
  address: string;
  entity_name: string;
  entity_type: string;
  registration_number: string;
  license_issue_date: string;
  first_name: string;
  middle_name: string;
  last_name: string;
  salutation: string;
  aadhaar_no: string;
  date_of_birth: string;
  occupation: string;
  residential_address_line1: string;
  residential_address_line2: string;
  residential_address_line3: string;
};

function pickText(...values: Array<unknown>): string {
  for (const value of values) {
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

function licenseIssueDateFromMeta(meta: Record<string, unknown>): string {
  const entityType = pickText(meta.entity_type, meta.entityType);
  const mapping = OWNER_REGISTRATION_META_BY_TYPE[entityType];
  if (mapping) {
    return pickText(meta[mapping.dateMetaKey]);
  }
  return pickText(
    meta.proprietorship_registration_date,
    meta.partnership_registration_date,
    meta.roc_registration_date,
    meta.llp_incorporation_date,
    meta.trust_registration_date,
    meta.govt_registration_date,
    meta.registration_date
  );
}

function addressFieldsFromMeta(meta: Record<string, unknown>): AddressFields {
  const address_line1 = pickText(meta.address_line1, meta.addressLine1);
  const address_line2 = pickText(meta.address_line2, meta.addressLine2);
  const address_line3 = pickText(meta.address_line3, meta.addressLine3);
  const city = pickText(meta.city);
  const pincode = pickText(meta.pincode, meta.pin_code, meta.zip);
  const address = pickText(meta.address);
  const entity_name = pickText(
    meta.entity_name,
    meta.entityName,
    meta.firm_name,
    meta.company_name,
    meta.companyName
  );
  const entity_type = pickText(meta.entity_type, meta.entityType);
  return {
    address_line1,
    address_line2,
    address_line3,
    city,
    pincode,
    address,
    entity_name,
    entity_type,
    registration_number: isNocasSurveyorType(meta.consultant_type)
      ? pickText(meta.nocas_surveyor_license_no)
      : getOwnerRegistrationNumberFromMetadata(meta, entity_type),
    license_issue_date: licenseIssueDateFromMeta(meta),
    first_name: pickText(meta.first_name, meta.firstName),
    middle_name: pickText(meta.middle_name, meta.middleName),
    last_name: pickText(meta.last_name, meta.lastName),
    salutation: pickText(meta.salutation),
    aadhaar_no: pickText(meta.aadhaar_no, meta.aadhar_no, meta.aadhaarNo),
    date_of_birth: pickText(meta.date_of_birth, meta.dateOfBirth, meta.dob),
    occupation: pickText(meta.occupation),
    residential_address_line1: pickText(
      meta.residential_address_line1,
      meta.residentialAddressLine1
    ),
    residential_address_line2: pickText(
      meta.residential_address_line2,
      meta.residentialAddressLine2
    ),
    residential_address_line3: pickText(
      meta.residential_address_line3,
      meta.residentialAddressLine3
    ),
  };
}

/**
 * Batch-load address lines + city/pincode from auth.users user_metadata.
 * Used by Applicant Details directory because get_owners / get_consultants_by_type
 * only return a combined `address` string.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const rawIds: unknown[] = Array.isArray(body?.user_ids) ? body.user_ids : [];
    const userIds: string[] = rawIds
      .filter((id): id is string => typeof id === "string" && id.trim().length > 0)
      .map((id) => id.trim());

    if (userIds.length === 0) {
      return NextResponse.json({ profiles: {} });
    }

    const serviceRole = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
    if (!serviceRole) {
      return NextResponse.json(
        { error: "Service role not configured" },
        { status: 500 }
      );
    }

    const admin = createClient(getSupabasePublicUrl(), serviceRole, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const uniqueIds: string[] = Array.from(new Set(userIds)).slice(0, 100);
    const profiles: Record<string, AddressFields> = {};

    await Promise.all(
      uniqueIds.map(async (userId) => {
        const { data, error } = await admin.auth.admin.getUserById(userId);
        if (error || !data?.user?.user_metadata) return;
        const meta = data.user.user_metadata as Record<string, unknown>;
        profiles[userId] = addressFieldsFromMeta(meta);
      })
    );

    return NextResponse.json({ profiles });
  } catch (err) {
    console.error("[directory-address-fields]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
