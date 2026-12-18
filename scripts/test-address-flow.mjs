/**
 * Address justify-block template wrapping.
 * Run: node --import tsx scripts/test-address-flow.mjs
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { rebalanceAddressJustifyBlocksInHtml } from "../app/utils/addressJustifyBlockBalance.ts";
import { reapplyApplicantAddressLayoutOnFieldMap } from "../app/utils/addressLinePreviewLayout.ts";
import { balanceTextAcrossLines } from "../app/utils/balanceTextAcrossLines.ts";
import { wrapApplicantAddressGroupsInTemplateHtml } from "../app/utils/addressDisplayTemplateHtml.ts";
import { resolveAddressLinesWithCityPincode } from "../app/utils/applicantRecordFields.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const appointmentSnippet = `
<td class="to-content">
  <p class="bold">$project_Name_Architect</p>
  <p class="bold">$project_Address_line1_Architect</p>
  <p class="bold">$project_Address_line2_Architect</p>
  <p class="bold">$project_Address_line3Architect</p>
</td>`;

const wrappedAppt = wrapApplicantAddressGroupsInTemplateHtml(appointmentSnippet);
assert.match(wrappedAppt, /<p class="address-justify-block">[\s\S]*Address_line1_Architect[\s\S]*<br>[\s\S]*Address_line3Architect/);
assert.doesNotMatch(wrappedAppt, /address-justify-lines|address-justify-flow/);

const clientSnippet = `
<div class="acceptance-cc-box">
  <p>$project_Client_Name</p>
  <p>$project_addressline1_Client</p>
  <p>$project_addressline2_Client</p>
  <p>$project_addressline3_Client</p>
</div>`;

const wrappedClient = wrapApplicantAddressGroupsInTemplateHtml(clientSnippet);
assert.match(
  wrappedClient,
  /<p class="address-justify-block">[\s\S]*addressline1_Client[\s\S]*<br>[\s\S]*addressline3_Client/
);
assert.equal((wrappedClient.match(/<br>/g) || []).length, 2);

const bpSnippet = `
<p class="bp-recipient-line">$project_addressline1_BuildingProposal</p>
<p class="bp-recipient-line">$project_addressline2_BuildingProposal</p>
<p class="bp-recipient-line">$project_addressline3_BuildingProposal</p>`;

const wrappedBp = wrapApplicantAddressGroupsInTemplateHtml(bpSnippet);
assert.doesNotMatch(wrappedBp, /address-justify-block/);

const acceptancePath = join(
  root,
  "html/General/consultants/architect/acceptance.html"
);
const acceptanceHtml = readFileSync(acceptancePath, "utf8");
const wrappedAcceptance = wrapApplicantAddressGroupsInTemplateHtml(acceptanceHtml);
assert.match(wrappedAcceptance, /acceptance-letter-body/);
assert.match(wrappedAcceptance, /address-justify-block/);
const bpStillBare = wrappedAcceptance.match(
  /<p class="bold bp-recipient-line"><span class="value-bold">\$project_addressline1_BuildingProposal<\/span><\/p>/
);
assert.ok(bpStillBare, "BP address line 1 must stay outside justify wrappers");

const dup = resolveAddressLinesWithCityPincode(
  "Village Eksar",
  "Off S.V.P. Road",
  "Borivali, Mumbai-400103",
  "Mumbai",
  "400103"
);
assert.equal(dup.line3, "Borivali, Mumbai-400103");

const idempotent = wrapApplicantAddressGroupsInTemplateHtml(wrappedClient);
assert.equal(idempotent, wrappedClient, "second pass must be a no-op when flow exists");

const mixedFrozenAndBare = `
<p class="address-justify-block">$project_addressline1_Client<br>$project_addressline2_Client<br>$project_addressline3_Client</p>
<p class="bold">$project_Address_line1_Architect</p>
<p class="bold">$project_Address_line2_Architect</p>
<p class="bold">$project_Address_line3Architect</p>`;
const mixedWrapped = wrapApplicantAddressGroupsInTemplateHtml(mixedFrozenAndBare);
assert.equal((mixedWrapped.match(/address-justify-block/g) || []).length, 2);

const eksarInput = [
  "**Village Eksar, Devidas Lane,**",
  "**Off S.V.P. Road, Near Devidas Lane Telephone Exchange,**",
  "**Borivali (West), Mumbai – 400103.**",
];
const eksarBalanced = balanceTextAcrossLines(eksarInput, 3);
const plainWords = (lines) =>
  lines
    .join(" ")
    .replace(/\*\*/g, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
assert.deepEqual(plainWords(eksarBalanced), plainWords(eksarInput));
assert.equal(eksarBalanced.length, 3);
assert.deepEqual(eksarBalanced, [
  "**Village Eksar, Devidas Lane, Off S.V.P. Road,**",
  "**Near Devidas Lane Telephone Exchange,**",
  "**Borivali (West), Mumbai – 400103.**",
]);

const substitutedBlock = `
<p class="address-justify-block"><span class="value-bold">Village Eksar, Devidas Lane,</span><br><span class="value-bold">Off S.V.P. Road, Near Devidas Lane Telephone Exchange,</span><br><span class="value-bold">Borivali (West), Mumbai – 400103.</span></p>`;
const rebalanced = rebalanceAddressJustifyBlocksInHtml(substitutedBlock);
assert.match(
  rebalanced,
  /Village Eksar, Devidas Lane, Off S\.V\.P\. Road,[\s\S]*Near Devidas Lane Telephone Exchange,[\s\S]*Borivali \(West\), Mumbai – 400103\./
);
assert.doesNotMatch(rebalanced, /\$project_/);

const tokenBlock = `<p class="address-justify-block">$project_addressline1_Client<br>$project_addressline2_Client<br>$project_addressline3_Client</p>`;
assert.equal(rebalanceAddressJustifyBlocksInHtml(tokenBlock), tokenBlock);

const catalogOverwrite = {
  project_addressline1_Client: "Village Eksar, Devidas Lane,",
  project_addressline2_Client:
    "Off S.V.P. Road, Near Devidas Lane Telephone Exchange,",
  project_addressline3_Client: "Borivali (West), Mumbai – 400103.",
  "{{CLIENT_ADDRESS_LINE1}}": "Village Eksar, Devidas Lane,",
  "{{CLIENT_ADDRESS_LINE2}}": "Near Devidas Lane Telephone Exchange,",
  "{{CLIENT_ADDRESS_LINE3}}": "Borivali (West), Mumbai – 400103.",
};
reapplyApplicantAddressLayoutOnFieldMap(catalogOverwrite);
const mixedSources = {
  project_addressline1_Client: "Village Eksar, Devidas Lane,",
  project_addressline2_Client:
    "Off S.V.P. Road, Near Devidas Lane Telephone Exchange,",
  project_addressline3_Client: "Borivali (West), Mumbai – 400103.",
  "{{CLIENT_ADDRESS_LINE1}}": "Village Eksar, Devidas Lane,",
  "{{CLIENT_ADDRESS_LINE2}}": "Near Devidas Lane Telephone Exchange,",
  "{{CLIENT_ADDRESS_LINE3}}": "Borivali (West), Mumbai – 400103.",
};
reapplyApplicantAddressLayoutOnFieldMap(mixedSources);
assert.match(
  mixedSources.project_addressline1_Client,
  /Off S\.V\.P\. Road/
);

const mergedClient = [
  catalogOverwrite.project_addressline1_Client,
  catalogOverwrite.project_addressline2_Client,
  catalogOverwrite.project_addressline3_Client,
].join(" ");
assert.match(mergedClient, /Off S\.V\.P\. Road/);
assert.match(catalogOverwrite["{{CLIENT_ADDRESS_LINE2}}"], /Telephone Exchange/);

const almostDup = {
  project_addressline1_Client:
    "Village Eksar, Devidas Lane, Off S.V.P. Road,",
  project_addressline2_Client: "Near Devidas Lane Telephone Exchange,",
  project_addressline3_Client: "Borivali (West), Mumbai – 400103.",
  "{{CLIENT_ADDRESS_LINE1}}": "Village Eksar, Devidas Lane,",
  "{{CLIENT_ADDRESS_LINE2}}": "Off S.V.P. Road, Near Devidas Lane Telephone Exchange,",
  "{{CLIENT_ADDRESS_LINE3}}": "Borivali (West), Mumbai – 400103.",
};
reapplyApplicantAddressLayoutOnFieldMap(almostDup);
const dupText = [
  almostDup.project_addressline1_Client,
  almostDup.project_addressline2_Client,
  almostDup.project_addressline3_Client,
].join(" ");
assert.equal((dupText.match(/Village/g) || []).length, 1);
assert.equal((dupText.match(/Borivali/g) || []).length, 1);
assert.match(dupText, /Off S\.V\.P\. Road/);

console.log("test-address-flow.mjs: OK");