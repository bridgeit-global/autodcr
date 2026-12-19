/** Person salutation for registration and application {{SALUTATION}} mapping. */

export const SALUTATION_MR = "Mr." as const;
export const SALUTATION_MRS = "Mrs." as const;

export type PersonSalutation = typeof SALUTATION_MR | typeof SALUTATION_MRS;

export const SALUTATION_OPTIONS: { value: PersonSalutation; label: string }[] = [
  { value: SALUTATION_MR, label: "Mr." },
  { value: SALUTATION_MRS, label: "Mrs." },
];

export function normalizeSalutation(raw: unknown): PersonSalutation | "" {
  const s = String(raw ?? "")
    .trim()
    .replace(/\s+/g, " ");
  if (!s) return "";
  const lower = s.toLowerCase().replace(/\./g, "");
  if (lower === "mr" || lower === "mister") return SALUTATION_MR;
  if (lower === "mrs" || lower === "missus") return SALUTATION_MRS;
  if (s === SALUTATION_MR || s === SALUTATION_MRS) return s;
  return "";
}

/** Returns normalized salutation or throws via message for API validation. */
export function requireSalutation(raw: unknown, fieldLabel = "Salutation"): PersonSalutation {
  const v = normalizeSalutation(raw);
  if (!v) {
    throw new Error(`Select ${fieldLabel} (Mr. or Mrs.)`);
  }
  return v;
}

export function isValidSalutation(raw: unknown): boolean {
  return normalizeSalutation(raw) !== "";
}

/** Form validation helper (required Mr. or Mrs.). */
export const validateSalutation = isValidSalutation;

const DEFAULT_PAC_CLIENT_HONORIFIC = "Shri/M/s.";

function pickText(...values: Array<unknown>): string {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

/**
 * Plot Area Certificate / BMC prose honorific before client name:
 * Individual + Mr. → Shri.; Individual + Mrs. → Smt.; entity → M/s.
 */
export function clientHonorificFromApplicant(
  row: Record<string, unknown> | null | undefined
): string {
  if (!row) return DEFAULT_PAC_CLIENT_HONORIFIC;
  const entityType = pickText(row.entity_type, row.entityType);
  const isIndividual =
    !entityType ||
    entityType.toLowerCase() === "individual" ||
    entityType.toLowerCase() === "proprietorship / individual";
  const sal = normalizeSalutation(row.salutation ?? row.Salutation);
  if (sal === SALUTATION_MRS) return "Smt.";
  if (sal === SALUTATION_MR) return "Shri.";
  if (!isIndividual) return "M/s.";
  return DEFAULT_PAC_CLIENT_HONORIFIC;
}