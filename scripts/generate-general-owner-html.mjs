/**
 * Generate owner annexure HTML under html/General/owner/.
 * Plinth + Development Completion also get Architect-pack copies under
 * html/General/consultants/architect/ (signer + letterhead follow each pack).
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const OUT = path.resolve(import.meta.dirname, "..", "html", "General", "owner");
const ARCH_OUT = path.resolve(
  import.meta.dirname,
  "..",
  "html",
  "General",
  "consultants",
  "architect"
);

const CSS = `
@page { size:A4; margin:17mm; }
*{box-sizing:border-box}
/* Match pipeline letter typography: 10pt / lh 1.5, Word-style inter-word justify. */
body{margin:0;background:#fff;color:#111;font-family:"Times New Roman",Times,serif;font-size:10pt;line-height:1.5}
.page{width:210mm;min-height:0;margin:14px auto;background:#fff;padding:17mm}
.form-title{text-align:center;font-weight:bold;text-decoration:underline;font-size:11pt;margin:0 0 1px;line-height:1.5}
.form-subtitle{text-align:center;font-size:10pt;margin:0 0 2px;line-height:1.5}
.annexure{text-align:center;font-weight:bold;margin:0;line-height:1.5;font-size:10pt}
.note{text-align:center;font-style:italic;margin:0 0 2px;font-size:10pt}
.center{text-align:center}.right{text-align:right}.bold{font-weight:bold}.underline{text-decoration:underline}
.value-bold{font-weight:bold}
.cc-label{font-weight:normal}
:root,body,.page{--letter-lead-col:0.6in}
.to-block{margin:0 0 1px}
.to-block .to-label{margin:0;padding:0;line-height:1.5;text-align:left}
.to-block .to-content{margin-left:var(--letter-lead-col)}
.to-block .to-content p{margin:0;padding:0;line-height:1.5;font-weight:bold;text-align:left}
p{margin:0;line-height:1.5;text-align:justify;text-justify:inter-word;text-align-last:left;hyphens:none}
.body-indent{text-indent:0.5in;text-align:justify;text-justify:inter-word;text-align-last:left;hyphens:none;line-height:1.5}
.meta-table,.label-value-table{border-collapse:collapse;width:100%;table-layout:auto;margin:0 0 1px}
.subject-reference-table{border-collapse:collapse;width:100%;table-layout:fixed;margin:0 0 1px}
.meta-table td,.subject-reference-table td,.label-value-table td{padding:0.15em 0;vertical-align:top;line-height:1.5;font-size:10pt}
.label-value-table.signer-details td{padding:0;line-height:1.2}
.meta-table .lbl,.label-value-table .field-label{width:1%;white-space:nowrap;padding-right:6px;font-weight:normal;font-size:10pt;text-align:right}
.keys-left .field-label{text-align:left}
.subject-reference-table .sr-label{width:var(--letter-lead-col);min-width:var(--letter-lead-col);max-width:var(--letter-lead-col);white-space:nowrap;padding-right:0;font-weight:normal;font-size:10pt;text-align:left;box-sizing:border-box}
.meta-table .meta-colon,.label-value-table .field-colon{width:10px;text-align:center;font-weight:normal;white-space:nowrap;padding:0.15em 4px}
.label-value-table.signer-details .field-colon{padding:0 4px 0 0;text-align:left}
.meta-table td:last-child,.subject-reference-table .sr-value,.label-value-table .field-value{text-align:left;word-break:break-word;overflow-wrap:anywhere}
/* No break-inside/before:avoid — Paged.js drops annexure body under letterhead margins. */
.closing{margin-top:0}
.closing>p{margin:0;line-height:1.5;text-align:left}
.sig{margin-top:0}
.sig>p{margin:0;line-height:1.5;text-align:left}
.sig .signer-role{margin:0;font-weight:bold;line-height:1.5;text-align:left}
.sig .architect-block .meta-line,.sig .consultant-block .meta-line{margin:0;line-height:1.5;text-align:left}
.sig .meta-label{font-weight:normal}
.cc{margin-top:0}
.cc p{margin:0;line-height:1.5;text-align:left}
.dsc-stamp-slot{width:180px;height:60px;margin:2px 0}
.dsc-stamp-slot--owner,.dsc-stamp-slot--consultant{margin-top:2px;margin-bottom:2px}
.stamp-note{text-align:center;font-weight:bold;margin:0 0 4px;text-transform:uppercase;font-size:10pt}
.field-row{margin:0;line-height:1.5}
.field-row .lbl{font-weight:normal}
/* Prefer .label-value-table for aligned values; keep .addr-cont unused. */
.addr-cont{margin:0;line-height:1.5;padding:0}
.person-photo-row{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin:2px 0}
.person-photo-row .person-fields{flex:1;min-width:0}
.photo-box{width:46mm;height:59mm;border:1px solid #111;flex-shrink:0;display:flex;align-items:center;justify-content:center;font-size:9pt;color:#666;overflow:hidden;background:#fff;padding:1.2mm;margin-top:1mm;margin-right:2mm}
.photo-box img{display:block;width:100%;height:100%;object-fit:cover;object-position:center top}
@media print{body{background:#fff}.page{width:auto;min-height:auto;margin:0;padding:0}}
`.trim();

const vb = (t) => `<span class="value-bold">${t}</span>`;

function dscSlot(role = "consultant") {
  const cls =
    role === "owner"
      ? "dsc-stamp-slot dsc-stamp-slot--owner"
      : role === "consultant"
        ? "dsc-stamp-slot dsc-stamp-slot--consultant"
        : "dsc-stamp-slot";
  return `<div class="${cls}" aria-hidden="true"></div>`;
}

function signerRow(label, valueHtml, { trClass = "", colon = ":" } = {}) {
  const cls = trClass ? ` class="${trClass}"` : "";
  return `<tr${cls}><td class="field-label">${label}</td><td class="field-colon">${colon}</td><td class="field-value">${valueHtml}</td></tr>`;
}

function architectSignerBlock({ includeDate = true, includeAddress = false } = {}) {
  const addr = includeAddress
    ? signerRow(
        "Address",
        `${vb("{{CONSULTANT_FIRM}}")}<br>${vb("{{ARCHITECT_ADDRESS_LINE_1}}")}<br>${vb("{{ARCHITECT_ADDRESS_LINE_2}}")}<br>${vb("{{ARCHITECT_ADDRESS_LINE_3}}")}`
      )
    : "";
  const dateRow = includeDate
    ? signerRow("Date", vb("{{LETTER_DATE}}"), { trClass: "architect-sign-date" })
    : "";
  // Role sits on the left, aligned with the Name / Reg / Address keys.
  const roleRow = signerRow(
    `<span class="signer-role">${vb("{{ARCHITECT_OR_LS_ROLE}}")}</span>`,
    "",
    { trClass: "signer-role-row", colon: "" }
  );
  return `<div class="architect-block">
<table class="label-value-table signer-details">
${roleRow}
${signerRow("Name", vb("{{ARCHITECT_LS_NAME}}"))}
${signerRow("{{ARCHITECT_OR_LS_REG_LABEL}}", vb("{{ARCHITECT_LS_REG_NO}}"))}
${signerRow("Valid upto", vb("{{ARCHITECT_LS_VALIDITY}}"))}
${addr}
${dateRow}
</table>
</div>`;
}

/** Owner-pack closing: same aligned label/value layout as the Architect signer block. */
function ownerSignerBlock() {
  const roleRow = signerRow(
    `<span class="signer-role">${vb("{{SIGNATORY_DESIGNATION}}")}</span>`,
    "",
    { trClass: "signer-role-row", colon: "" }
  );
  return `<p>For ${vb("{{OWNER_FIRM}}")},</p>
${dscSlot("owner")}
<div class="architect-block">
<table class="label-value-table signer-details">
${roleRow}
${signerRow("Name", vb("{{OWNER_NAME}}"))}
${signerRow(
  "Address",
  `${vb("{{OWNER_FIRM}}")}<br>${vb("{{OWNER_ADDRESS_LINE_1}}")}<br>${vb("{{OWNER_ADDRESS_LINE_2}}")}<br>${vb("{{OWNER_ADDRESS_LINE_3}}")}`
)}
${signerRow("Date", vb("{{LETTER_DATE}}"), { trClass: "architect-sign-date" })}
</table>
</div>`;
}

function architectClosingSig({ includeDate = true, includeAddress = false } = {}) {
  return `<p>For ${vb("{{CONSULTANT_FIRM}}")},</p>
${dscSlot("consultant")}
${architectSignerBlock({ includeDate, includeAddress })}`;
}

function closing(sigInner, { cc = "", yours = "Yours Faithfully,", thanking = true } = {}) {
  return `<div class="closing">
${thanking ? `<p class="closing-line">Thanking you,</p>` : ""}
<p class="closing-line">${yours}</p>
<div class="sig">
${sigInner}
</div>
${cc}
</div>`;
}

function bpToBlock() {
  return `<div class="to-block">
<p class="to-label">To,</p>
<div class="to-content">
<p>The Executive Engineer (B.P.) - ${vb("{{WARD}}")} Ward,</p>
<p>O/o The Dy.Ch.Eng.(B.P.) ${vb("{{SUBURB}}")},</p>
<p>Brihanmumbai Municipal Corporation,</p>
<p>${vb("{{BP_ADDRESS_LINE_1}}")}</p>
<p>${vb("{{BP_ADDRESS_LINE_2}}")}</p>
<p>${vb("{{BP_ADDRESS_LINE_3}}")}</p>
</div>
</div>`;
}

function plotLine() {
  return vb("{{PLOT_CS_CTS_NO}}");
}

function divisionLine() {
  return vb("{{VILLAGE_DIVISION}}");
}

function wrap(title, body, opts = {}) {
  const keysLeft = Boolean(opts.keysLeft);
  const pageClass = keysLeft ? "page keys-left" : "page";
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<style>
${CSS}
</style>
</head>
<body>
<main class="${pageClass}">
${body}
</main>
</body>
</html>
`;
}

function plinthBody(sigInner) {
  return `
<div class="annexure">ANNEXURE 14</div>
<div class="form-subtitle">[Regulations No.11(4)]</div>
<div class="form-title">Form of intimation of Completion of Work upto Plinth Level</div>
${bpToBlock()}
<p>Sir,</p>
<p class="body-indent">The construction upto plinth/column upto plinth level has been completed in Building No. ${vb("{{BUILDING_NO}}")} on/in ${plotLine()} ${divisionLine()} Road/Street ${vb("{{PROPERTY_ADDRESS}}")} Ward ${vb("{{WARD}}")} in accordance with your permission No. ${vb("{{FILE_NO}}")} dated ${vb("{{LAST_APPROVAL_NO}}")} under my supervision and in accordance with the sanctioned plan.</p>
<p class="body-indent">Please check the completed work and permit me to proceed with the rest of the work.</p>
${closing(sigInner, { thanking: true })}
`;
}

function dccBody(sigInner, annexureNo = "16") {
  return `
<div class="annexure">ANNEXURE ${annexureNo}</div>
<div class="form-subtitle">(Regulations No.11(6)&amp; (7))</div>
<div class="form-title">Form for Development completion certificate</div>
${bpToBlock()}
<p>Sir,</p>
<p class="body-indent">I certify that the erection/re-erection or part/full development work in/on building/ part building No. ${vb("{{BUILDING_NO}}")} on/in ${plotLine()} ${divisionLine()} situated at ${vb("{{PROPERTY_ADDRESS}}")} Ward ${vb("{{WARD}}")} has been supervised by me and has been completed on according to the plans sanctioned (office communication No. ${vb("{{FILE_NO}}")} dated ${vb("{{LAST_APPROVAL_DATE}}")}).</p>
<p class="body-indent">The work has been completed to my best satisfaction the workmanship and all the materials (type and grade) have been used strictly in accordance with general and detailed specifications. No provisions of the Act or Development Control Regulations or no requisitions made, conditions prescribed or orders issued thereunder have been transgressed in the course of the work. I am enclosing three copies of the completion plans, one of which is cloth mounted. The building is fit for occupancy for which it has been erected/re-erected or altered, constructed and enlarged.</p>
<p class="body-indent">I have to request you to arrange for the inspection and give permission for the occupation of the building.</p>
${closing(sigInner, { thanking: true })}
`;
}

const files = {
  "plinth-completion.html": wrap(
    "Intimation of Completion of Work upto Plinth Level",
    plinthBody(ownerSignerBlock())
  ),

  "development-completion-certificate.html": wrap(
    "Development completion certificate",
    dccBody(ownerSignerBlock())
  ),

  // Architect-pack copies (same body; Architect/L.S. closes)
  "__arch__/plinth-completion.html": wrap(
    "Intimation of Completion of Work upto Plinth Level",
    plinthBody(architectClosingSig({ includeDate: true, includeAddress: true }))
  ),

  "__arch__/development-completion-certificate.html": wrap(
    "Development completion certificate",
    dccBody(architectClosingSig({ includeAddress: true }), "16")
  ),


  "owners-plot-area-affidavit.html": wrap(
    "Owner's Plot Area Affidavit",
    `
<style>
/* Half page reserved for stamp paper (A4 content area ≈ 263mm; half ≈ 131.5mm). */
.stamp-paper-top{height:131.5mm}
.affidavit-next-page{break-before:page !important;page-break-before:always !important}
.affidavit-closing{width:100%;border-collapse:collapse;margin:8px 0 0;table-layout:fixed}
.affidavit-closing > tbody > tr > td{padding:0;vertical-align:top;border:0}
.affidavit-closing-left{width:58%}
.affidavit-closing-right{width:42%}
.affidavit-affirmation{width:100%;border-collapse:collapse}
.affidavit-affirmation td{padding:0;line-height:1.5;vertical-align:top;border:0;font-size:10pt}
.affidavit-affirmation .affidavit-affirmation-text{padding-left:0.5in;text-align:left}
.affidavit-affirmation .affidavit-paren{width:18px;text-align:right;white-space:nowrap}
.affidavit-signer{width:max-content;max-width:100%;margin-left:auto;margin-right:8mm;text-align:left}
.affidavit-signer p{margin:0;line-height:1.5;text-align:left}
</style>
<div class="stamp-paper-top" aria-hidden="true"></div>
<div class="annexure">ANNEXURE 4</div>
<div class="form-title">Owner's Plot Area Affidavit</div>
${bpToBlock()}
<table class="subject-reference-table">
  <tr>
    <td class="sr-label">Subject:</td>
    <td class="sr-value"><span class="value-bold">Owner's Plot Area Affidavit.</span></td>
  </tr>
  <tr>
    <td class="sr-label">Project:</td>
    <td class="sr-value">${vb("Proposed redevelopment on plot bearing {{PLOT_CS_CTS_NO}} of Village- {{VILLAGE}} at {{PROPERTY_ADDRESS}} in {{WARD}} Ward.")}</td>
  </tr>
  <tr>
    <td class="sr-label">Ref:</td>
    <td class="sr-value">${vb("{{PLANNING_AUTHORITY}} Proposal No. {{FILE_NO}}")}</td>
  </tr>
</table>
<p class="body-indent">I/We, ${vb("{{APPLICANT_NAME}}")}, ${vb("{{SIGNATORY_DESIGNATION}}")}, ${vb("{{OWNER_FIRM}}")} having its office at ${vb("{{COMMUNICATION_ADDRESS}}")} and possessing the rights of development by virtue Conveyance/ Lease/ Development Agreement/ Power of Attorney dated ${vb("{{DEVELOPMENT_RIGHTS_DATE}}")} for the property bearing Survey No. ${vb("{{S_NO}}")}, Hissa No. ${vb("{{H_NO}}")} &amp; ${plotLine()} of Village- ${vb("{{VILLAGE}}")} at ${vb("{{PROPERTY_ADDRESS}}")} in ${vb("{{WARD}}")} Ward, and having my residence/office at ${vb("{{OWNER_ADDRESS_LINE_1}}")}, do solemnly affirm and say as under:</p>
<div class="affidavit-next-page">
<div class="stamp-paper-top" aria-hidden="true"></div>
<p class="body-indent">I have submitted the plans through my Architect/Licensed Surveyor ${vb("{{ARCHITECT_LS_NAME}}")} having License No. ${vb("{{ARCHITECT_LS_REG_NO}}")} for development of the aforesaid property.</p>
<p class="body-indent">In order to verify the area, I have also carried out survey of the said plot through my Architect/ Licensed surveyor to ascertain the correctness of the area.</p>
<p class="body-indent">I say that my Architect/Licensed Surveyor has certified the said area on the basis of the property register card duly certified by the Superintendent of Land Records and/or on the basis survey carried out as per the boundaries of the property shown by me/us.</p>
<p class="body-indent">The said area works out to ${vb("{{PLOT_AREA}}")} Sq. M. (${vb("{{PLOT_AREA_WORDS}}")} Square Meters) and F.S.I is claimed for the plot area ${vb("{{PLOT_AREA}}")} Sq. M. (${vb("{{PLOT_AREA_WORDS}}")} Square Meters)</p>
<p class="body-indent">It may also be stated here that I/we do not hold /own any contiguous land with the subject land.</p>
<table class="affidavit-closing">
<tr>
<td class="affidavit-closing-left">
<table class="affidavit-affirmation">
<tr>
<td class="affidavit-affirmation-text">Solemnly affirmed at ${vb("{{CITY}}")}</td>
<td class="affidavit-paren">)</td>
</tr>
<tr>
<td class="affidavit-affirmation-text">Dated this ${vb("{{AFFIDAVIT_DAY}}")} Day of ${vb("{{AFFIDAVIT_MONTH}}")}, ${vb("{{AFFIDAVIT_YEAR}}")}</td>
<td class="affidavit-paren">)</td>
</tr>
</table>
</td>
<td class="affidavit-closing-right">
<div class="affidavit-signer">
<p>For ${vb("{{OWNER_FIRM}}")},</p>
${dscSlot("owner")}
<p>${vb("{{SIGNATORY_DESIGNATION}}")}</p>
</div>
</td>
</tr>
</table>
</div>
`
  ),

  "personal-identification-information.html": wrap(
    "Personal Identification Information",
    `
<style>
/* Keep the colons of the project rows and the person rows in one vertical line. */
.label-value-table .field-label{width:42mm;min-width:42mm;max-width:42mm}
[data-letter-token="OFFICE_ADDRESS"],[data-letter-token="RESIDENTIAL_ADDRESS"]{white-space:pre-line}
</style>
<div class="form-title">PERSONAL IDENTIFICATION INFORMATION</div>
<table class="label-value-table">
<tr><td class="field-label">Name of Project</td><td class="field-colon">:</td><td class="field-value">${vb("{{PROJECT_TITLE}}")}</td></tr>
<tr><td class="field-label">Name of Entity</td><td class="field-colon">:</td><td class="field-value">${vb("{{OWNER_FIRM}}")}</td></tr>
<tr><td class="field-label">Address of Project</td><td class="field-colon">:</td><td class="field-value">${vb("{{PLOT_CS_CTS_NO}}")} of ${vb("{{VILLAGE_DIVISION}}")}, ${vb("{{PROPERTY_ADDRESS}}")}, ${vb("{{WARD}}")} Ward.</td></tr>
</table>
<div class="person-photo-row">
<div class="person-fields">
<table class="label-value-table">
<tr><td class="field-label">${vb("{{SIGNATORY_DESIGNATION}}")}</td><td class="field-colon">:</td><td class="field-value">${vb("{{SALUTATION}}")} ${vb("{{APPLICANT_NAME}}")}</td></tr>
<tr><td class="field-label">Office Address</td><td class="field-colon">:</td><td class="field-value">${vb("{{OFFICE_ADDRESS}}")}</td></tr>
<tr><td class="field-label">Residential Address</td><td class="field-colon">:</td><td class="field-value">${vb("{{RESIDENTIAL_ADDRESS}}")}</td></tr>
<tr><td class="field-label">Mobile no.</td><td class="field-colon">:</td><td class="field-value">${vb("{{MOBILE}}")}</td></tr>
<tr><td class="field-label">Email ID</td><td class="field-colon">:</td><td class="field-value">${vb("{{EMAIL_ID}}")}</td></tr>
<tr><td class="field-label">Permanent Account No.</td><td class="field-colon">:</td><td class="field-value">${vb("{{PAN}}")}</td></tr>
<tr><td class="field-label">AADHAR</td><td class="field-colon">:</td><td class="field-value">${vb("{{AADHAR}}")}</td></tr>
<tr><td class="field-label">Date of Birth</td><td class="field-colon">:</td><td class="field-value">${vb("{{DATE_OF_BIRTH}}")}</td></tr>
<tr><td class="field-label">Occupation</td><td class="field-colon">:</td><td class="field-value">${vb("{{OCCUPATION}}")}</td></tr>
</table>
</div>
<div class="photo-box" aria-label="Photo">Photo</div>
</div>
<div class="sig">
<p>For ${vb("{{OWNER_FIRM}}")},</p>
${dscSlot("owner")}
<p>${vb("{{SIGNATORY_DESIGNATION}}")}</p>
</div>
`,
    { keysLeft: true }
  ),
};

await mkdir(OUT, { recursive: true });
await mkdir(ARCH_OUT, { recursive: true });
for (const [name, html] of Object.entries(files)) {
  const isArch = name.startsWith("__arch__/");
  const destName = isArch ? name.slice("__arch__/".length) : name;
  const dest = path.join(isArch ? ARCH_OUT : OUT, destName);
  await writeFile(dest, html, "utf8");
  console.log("wrote", isArch ? path.join("consultants/architect", destName) : destName);
}
console.log("done", Object.keys(files).length, "files");
