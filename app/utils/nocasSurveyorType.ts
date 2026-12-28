/** Consultant type that signs the AAI NOC Site Elevation and Site Coordinates certificate. */
export const NOCAS_SURVEYOR_TYPE = "Licensed Surveyor - NOCAS";

export function isNocasSurveyorType(type: unknown): boolean {
  return String(type ?? "").trim().toLowerCase() === NOCAS_SURVEYOR_TYPE.toLowerCase();
}
