/**
 * Sanity checks on wrapped address HTML (no text-align-last:justify on blocks).
 * Run: node --import tsx scripts/verify-address-preview-snippet.mjs
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { wrapApplicantAddressGroupsInTemplateHtml } from "../app/utils/addressDisplayTemplateHtml.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const acceptanceHtml = readFileSync(
  join(root, "html/General/consultants/architect/acceptance.html"),
  "utf8"
);
const out = wrapApplicantAddressGroupsInTemplateHtml(acceptanceHtml);

assert.match(out, /\baddress-justify-block\b/);
assert.doesNotMatch(
  out,
  /address-justify-block[^>]*style="[^"]*text-align-last\s*:\s*justify/i
);
assert.doesNotMatch(out, /text-align-last:\s*justify/i);

console.log("verify-address-preview-snippet.mjs: OK");