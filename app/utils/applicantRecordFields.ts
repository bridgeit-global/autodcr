export function addressLinesFromResidential(raw: string): {
  line1: string;
  line2: string;
  line3: string;
} {
  const text = raw.trim();
  if (!text) return { line1: "", line2: "", line3: "" };
  const parts = text
    .split(/\n|,/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length <= 1) return { line1: parts[0] ?? "", line2: "", line3: "" };
  if (parts.length === 2) return { line1: parts[0], line2: parts[1], line3: "" };
  return {
    line1: parts[0],
    line2: parts.slice(1, -1).join(", "),
    line3: parts[parts.length - 1],
  };
}

function pickText(...values: Array<unknown>): string {
  for (const value of values) {
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

export type PersonalIdentificationStorageFields = {
  aadhaar_no?: string;
  date_of_birth?: string;
  occupation?: string;
  residential_address_line1?: string;
  residential_address_line2?: string;
  residential_address_line3?: string;
  residential_address?: string;
};

/** Identity extras stored on applicant_details for Personal Identification Information. */
export function personalIdentificationStorageFieldsFromRecord(
  rec: Record<string, unknown> | null | undefined
): PersonalIdentificationStorageFields {
  if (!rec) return {};
  const aadhaar_no = pickText(rec.aadhaar_no, rec.aadhar_no, rec.aadhaarNo, rec.aadharNo);
  const date_of_birth = pickText(rec.date_of_birth, rec.dateOfBirth, rec.dob);
  const occupation = pickText(rec.occupation);
  const residential_address_line1 = pickText(
    rec.residential_address_line1,
    rec.residentialAddressLine1
  );
  const residential_address_line2 = pickText(
    rec.residential_address_line2,
    rec.residentialAddressLine2
  );
  const residential_address_line3 = pickText(
    rec.residential_address_line3,
    rec.residentialAddressLine3
  );
  const residential_address =
    [residential_address_line1, residential_address_line2, residential_address_line3]
      .filter(Boolean)
      .join("\n") ||
    (residential_address_line1 || residential_address_line2 || residential_address_line3
      ? ""
      : pickText(rec.residential_address));
  const out: PersonalIdentificationStorageFields = {};
  if (aadhaar_no) out.aadhaar_no = aadhaar_no;
  if (date_of_birth) out.date_of_birth = date_of_birth;
  if (occupation) out.occupation = occupation;
  if (residential_address_line1) out.residential_address_line1 = residential_address_line1;
  if (residential_address_line2) out.residential_address_line2 = residential_address_line2;
  if (residential_address_line3) out.residential_address_line3 = residential_address_line3;
  if (residential_address) out.residential_address = residential_address;
  return out;
}

export function joinApplicantAddressLines(
  line1: unknown,
  line2: unknown,
  line3: unknown
): string {
  return [pickText(line1), pickText(line2), pickText(line3)].filter(Boolean).join("\n");
}

function parseDateOfBirthParts(
  value: string
): { year: number; month: number; day: number } | null {
  const raw = value.trim();
  if (!raw) return null;
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  const dmy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(raw);
  const year = iso ? Number(iso[1]) : dmy ? Number(dmy[3]) : NaN;
  const month = iso ? Number(iso[2]) : dmy ? Number(dmy[2]) : NaN;
  const day = iso ? Number(iso[3]) : dmy ? Number(dmy[1]) : NaN;
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    return null;
  }
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const probe = new Date(year, month - 1, day);
  if (
    probe.getFullYear() !== year ||
    probe.getMonth() !== month - 1 ||
    probe.getDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

/** Completed years of age from a stored date of birth, as of `asOf` (local calendar). */
export function applicantAgeFromDateOfBirth(
  dateOfBirth: string,
  asOf: Date = new Date()
): string {
  const parts = parseDateOfBirthParts(dateOfBirth);
  if (!parts) return "";
  let age = asOf.getFullYear() - parts.year;
  const asOfMonth = asOf.getMonth() + 1;
  const asOfDay = asOf.getDate();
  if (asOfMonth < parts.month || (asOfMonth === parts.month && asOfDay < parts.day)) {
    age -= 1;
  }
  if (age < 0 || age > 150) return "";
  return String(age);
}

export function officeAddressFromApplicantRecord(
  rec: Record<string, unknown> | null | undefined
): string {
  if (!rec) return "";
  return (
    joinApplicantAddressLines(rec.address_line1, rec.address_line2, rec.address_line3) ||
    joinApplicantAddressLines(rec.addressLine1, rec.addressLine2, rec.addressLine3)
  );
}

export function residentialAddressFromApplicantRecord(
  rec: Record<string, unknown> | null | undefined
): string {
  const stored = personalIdentificationStorageFieldsFromRecord(rec);
  return stored.residential_address || "";
}

/** Person name from an applicant row / owner profile. Ignores firm `name`. */
export function personNameFromApplicantRecord(
  rec: Record<string, unknown> | null | undefined
): string {
  if (!rec) return "";
  const first = pickText(rec.first_name, rec.firstName);
  const middle = pickText(rec.middle_name, rec.middleName);
  const last = pickText(rec.last_name, rec.lastName);
  return [first, middle, last].filter(Boolean).join(" ").trim();
}

/** Person name when stored; otherwise the row `name` (consultants, individuals). */
export function displayNameFromApplicantRecord(
  rec: Record<string, unknown> | null | undefined
): string {
  return personNameFromApplicantRecord(rec) || pickText(rec?.name) || "";
}

/** Company / firm name from auth.users `raw_user_meta_data` (owner registration). */
export function pickEntityNameFromUserMeta(
  meta: Record<string, unknown> | null | undefined
): string {
  if (!meta) return "";
  return pickText(
    meta.entity_name,
    meta.entityName,
    meta.firm_name,
    meta.company_name,
    meta.companyName
  );
}

/** Legal entity type from auth.users `raw_user_meta_data` or applicant row. */
export function pickEntityTypeFromUserMeta(
  meta: Record<string, unknown> | null | undefined
): string {
  if (!meta) return "";
  return pickText(meta.entity_type, meta.entityType);
}

/** Registration entity types (must match RegistrationForm ENTITY_TYPES). */
export const KNOWN_ENTITY_TYPES = [
  "Proprietorship",
  "Individual",
  "Partnership Firm",
  "Pvt. Ltd. / Ltd. Company",
  "LLP",
  "Trust / Society",
  "Govt. / PSU / Local Body",
] as const;

export function isKnownEntityType(value: string): boolean {
  const normalized = value.trim().toLowerCase();
  if (!normalized) return false;
  return KNOWN_ENTITY_TYPES.some((t) => t.toLowerCase() === normalized);
}

/** Prefer auth metadata `entity_type`; ignore company names stored in the wrong field. */
export function resolveOwnerEntityTypeForDesignation(opts: {
  applicantEntityType?: string | null;
  ownerMeta?: Record<string, unknown> | null;
  companyName?: string | null;
}): string {
  const company = opts.companyName?.trim().toLowerCase() || "";
  const fromMeta = pickEntityTypeFromUserMeta(opts.ownerMeta);
  if (fromMeta && isKnownEntityType(fromMeta)) return fromMeta;

  const fromApplicant = opts.applicantEntityType?.trim() || "";
  if (
    fromApplicant &&
    isKnownEntityType(fromApplicant) &&
    fromApplicant.toLowerCase() !== company
  ) {
    return fromApplicant;
  }

  if (fromMeta && fromMeta.toLowerCase() !== company) return fromMeta;
  return "";
}

/**
 * Map owner `entity_type` to the signatory line under the DSC (e.g. Director).
 * Individual owners sign in their own name, so they get no designation line.
 */
export function entityTypeToSignatoryDesignation(entityType: string): string {
  if (!isKnownEntityType(entityType)) return "";
  const normalized = entityType.trim().toLowerCase();
  switch (normalized) {
    case "proprietorship":
      return "Proprietor";
    case "individual":
      return "";
    case "pvt. ltd. / ltd. company":
      return "Director";
    case "llp":
      return "Designated Partner";
    case "trust / society":
      return "Trustee";
    case "partnership firm":
      return "Partner";
    case "govt. / psu / local body":
      return "Department";
    default:
      return "";
  }
}

export const ENTITY_SIGNER_AUTHORIZED_LABEL = "Authorized Signatory";

/** Entity types that show the Entity Signer dropdown (not Proprietorship / Individual). */
export function ownerRequiresEntitySignerPicker(entityType: string): boolean {
  return entitySignerOptionsForType(entityType).length > 0;
}

export function entitySignerOptionsForType(
  entityType: string
): { value: string; label: string }[] {
  const role = entityTypeToSignatoryDesignation(entityType);
  if (!role) return [];
  return [
    { value: role, label: role },
    {
      value: ENTITY_SIGNER_AUTHORIZED_LABEL,
      label: ENTITY_SIGNER_AUTHORIZED_LABEL,
    },
  ];
}

export function pickEntitySignerFromMeta(
  meta: Record<string, unknown> | null | undefined
): string {
  if (!meta) return "";
  return pickText(meta.entity_signer, meta.entitySigner);
}

export function isValidEntitySignerForType(
  entityType: string,
  signer: string
): boolean {
  const trimmed = signer.trim();
  if (!trimmed) return false;
  return entitySignerOptionsForType(entityType).some(
    (opt) => opt.value === trimmed
  );
}

/** Print label under DSC: saved `entity_signer` when valid, else legacy mapping from entity type. */
export function resolveOwnerSignatoryDesignationForPrint(opts: {
  entityType: string;
  entitySigner?: string | null;
}): string {
  const entityType = opts.entityType.trim();
  const saved = opts.entitySigner?.trim() || "";
  if (saved && isValidEntitySignerForType(entityType, saved)) {
    return saved;
  }
  return entityTypeToSignatoryDesignation(entityType);
}

/**
 * Label for the person row on Personal Identification Information.
 * Uses the same entity_type / entity_signer mapping as owner applications.
 * Individual owners are labelled "Owner".
 */
export function personalIdentificationDesignationFromMeta(
  meta: Record<string, unknown> | null | undefined
): string {
  const entityType = pickEntityTypeFromUserMeta(meta);
  if (entityType.trim().toLowerCase() === "individual") return "Owner";
  return (
    resolveOwnerSignatoryDesignationForPrint({
      entityType,
      entitySigner: pickEntitySignerFromMeta(meta),
    }) || "Name of Person"
  );
}

export type ApplicantRosterJson = { applicants: Record<string, unknown>[] };

/** Canonical applicant row for public.applicants.applicant_details (includes address_line1–3). */
export function serializeApplicantRowForStorage(
  row: Record<string, unknown>
): Record<string, unknown> {
  const user_id = pickText(row.user_id, row.userId);
  const applicantType = pickText(row.applicantType, row.applicant_type);
  const name = pickText(row.name) || "-";
  const identityFields = personalIdentificationStorageFieldsFromRecord(row);
  const residentialRaw = pickText(
    row.residentialAddress,
    identityFields.residential_address ? "" : row.residential_address,
    row.address
  );

  let line1 = pickText(row.address_line1, row.addressLine1);
  let line2 = pickText(row.address_line2, row.addressLine2);
  let line3 = pickText(row.address_line3, row.addressLine3);
  if (!line1 && !line2 && !line3 && residentialRaw) {
    const split = addressLinesFromResidential(residentialRaw);
    line1 = split.line1;
    line2 = split.line2;
    line3 = split.line3;
  }

  const city = pickText(row.city);
  const pincode = pickText(row.pincode, row.pin_code, row.zip);
  const resolved = resolveAddressLinesWithCityPincode(line1, line2, line3, city, pincode);
  const residentialAddress =
    residentialRaw ||
    [resolved.line1, resolved.line2, resolved.line3].filter(Boolean).join(", ") ||
    "-";

  const out: Record<string, unknown> = {
    applicantType,
    name,
    contactNumber: pickText(row.contactNumber, row.contact_number) || "-",
    email: pickText(row.email, row.emailAddress, row.email_address) || "-",
    registrationNumber:
      pickText(row.registrationNumber, row.registrationNo, row.registration_number) || "-",
    panNo: pickText(row.panNo, row.pan_no, row.pan) || "-",
    licenseIssueDate: pickText(row.licenseIssueDate, row.license_issue_date) || "-",
    residentialAddress,
    officeAddress: pickText(row.officeAddress, row.office_address) || "-",
  };

  if (user_id) out.user_id = user_id;
  if (line1) out.address_line1 = line1;
  if (line2) out.address_line2 = line2;
  if (line3) out.address_line3 = line3;
  if (city) out.city = city;
  if (pincode) out.pincode = pincode;
  const entityType = pickText(row.entity_type, row.entityType);
  if (entityType) out.entity_type = entityType;
  const entityName = pickText(
    row.entity_name,
    row.entityName,
    row.firm_name,
    row.company_name,
    row.companyName
  );
  if (entityName) out.entity_name = entityName;
  const firstName = pickText(row.first_name, row.firstName);
  const middleName = pickText(row.middle_name, row.middleName);
  const lastName = pickText(row.last_name, row.lastName);
  if (firstName) out.first_name = firstName;
  if (middleName) out.middle_name = middleName;
  if (lastName) out.last_name = lastName;
  const salutation = pickText(row.salutation, row.Salutation);
  if (salutation) out.salutation = salutation;
  Object.assign(out, identityFields);

  return out;
}

export function serializeApplicantRosterForStorage(applicants: unknown[]): ApplicantRosterJson {
  const rows = (Array.isArray(applicants) ? applicants : [])
    .filter(
      (a): a is Record<string, unknown> =>
        !!a && typeof a === "object" && !Array.isArray(a)
    )
    .map(serializeApplicantRowForStorage)
    .filter((a) => typeof a.user_id === "string" && String(a.user_id).trim());

  return { applicants: rows };
}

export function addressLinesFromApplicantRecord(
  rec: Record<string, unknown> | null | undefined
): { line1: string; line2: string; line3: string; company: string } {
  if (!rec) return { line1: "", line2: "", line3: "", company: "" };
  let line1 = pickText(rec.address_line1, rec.addressLine1);
  let line2 = pickText(rec.address_line2, rec.addressLine2);
  let line3 = pickText(rec.address_line3, rec.addressLine3);
  if (!line1 && !line2 && !line3) {
    const combined = pickText(rec.residentialAddress, rec.residential_address, rec.address);
    if (combined) {
      const split = addressLinesFromResidential(combined);
      line1 = split.line1;
      line2 = split.line2;
      line3 = split.line3;
    }
  }
  const company = pickText(
    rec.entity_name,
    rec.entityName,
    rec.firm_name,
    rec.company_name
  );
  return { line1, line2, line3, company };
}

export function ensureTrailingPeriodOnAddressLine3(value: string): string {
  const s = value.trim();
  if (!s) return "";
  if (/[.!?…]\s*$/.test(s)) return s;
  return `${s}.`;
}

/** Strip trailing commas, periods, and whitespace before letter formatting. */
export function stripTrailingAddressPunctuation(value: string): string {
  return value.replace(/[,.!?…\s]+$/g, "").trim();
}

export function formatAddressLineWithComma(value: string): string {
  const s = stripTrailingAddressPunctuation(value);
  if (!s) return "";
  return `${s},`;
}

/** `"Mumbai-400053"` when either part exists; empty when both missing. */
export function formatCityPincode(
  city?: string | null,
  pincode?: string | null
): string {
  const c = typeof city === "string" ? city.trim() : "";
  const p = typeof pincode === "string" ? pincode.trim() : "";
  if (!c && !p) return "";
  return `${c}-${p}`;
}

/**
 * Place city-pincode relative to the three address lines:
 * - If line3 exists → append `, city-pincode` onto line3
 * - If line3 is empty → city-pincode alone becomes line3 (its own line)
 */
export function resolveAddressLinesWithCityPincode(
  line1: string,
  line2: string,
  line3: string,
  city?: string | null,
  pincode?: string | null
): { line1: string; line2: string; line3: string } {
  const l1 = stripTrailingAddressPunctuation(line1);
  const l2 = stripTrailingAddressPunctuation(line2);
  const l3 = stripTrailingAddressPunctuation(line3);
  const cityPincode = formatCityPincode(city, pincode);
  if (!cityPincode) {
    return { line1: l1, line2: l2, line3: l3 };
  }
  const pin = typeof pincode === "string" ? pincode.trim() : "";
  const line3AlreadyHasCityPincode = (line: string): boolean => {
    if (!line) return false;
    const lower = line.toLowerCase();
    if (lower.includes(cityPincode.toLowerCase())) return true;
    if (pin && line.includes(pin)) return true;
    return false;
  };
  if (l3) {
    if (line3AlreadyHasCityPincode(l3)) {
      return { line1: l1, line2: l2, line3: l3 };
    }
    return { line1: l1, line2: l2, line3: `${l3}, ${cityPincode}` };
  }
  // No address_line3 — keep city-pincode on its own line (line3 slot).
  return { line1: l1, line2: l2, line3: cityPincode };
}

/** Append `, city-pincode` after an address line (typically line3 when it exists). */
export function appendCityPincodeToAddressLine3(
  line3: string,
  city?: string | null,
  pincode?: string | null
): string {
  const base = stripTrailingAddressPunctuation(line3);
  const suffix = formatCityPincode(city, pincode);
  if (!suffix) return base;
  if (!base) return suffix;
  return `${base}, ${suffix}`;
}

/**
 * Formats up to three address lines for appointment/acceptance HTML letters:
 * non-final non-empty lines end with ",", the last non-empty line ends with ".".
 * City/pincode: appended to line3 when present; otherwise shown alone on line3
 * (never merged onto line2).
 */
export function formatAddressLinesForLetterDisplay(
  line1: string,
  line2: string,
  line3: string,
  city?: string | null,
  pincode?: string | null
): { line1: string; line2: string; line3: string } {
  const resolved = resolveAddressLinesWithCityPincode(line1, line2, line3, city, pincode);
  const sanitized = [resolved.line1, resolved.line2, resolved.line3];
  const nonEmpty = sanitized
    .map((line, index) => ({ line, index }))
    .filter((entry) => entry.line.length > 0);
  const result: [string, string, string] = ["", "", ""];
  nonEmpty.forEach((entry, idx) => {
    const isLast = idx === nonEmpty.length - 1;
    result[entry.index] = isLast
      ? ensureTrailingPeriodOnAddressLine3(entry.line)
      : formatAddressLineWithComma(entry.line);
  });
  return { line1: result[0], line2: result[1], line3: result[2] };
}

/** Pick city/pincode from an applicant row or user_metadata object. */
export function pickCityPincodeFromRecord(
  rec: Record<string, unknown> | null | undefined
): { city: string; pincode: string } {
  if (!rec) return { city: "", pincode: "" };
  return {
    city: pickText(rec.city),
    pincode: pickText(rec.pincode, rec.pin_code, rec.zip),
  };
}
