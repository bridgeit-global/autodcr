/**
 * Generate supervision-memo.html under html/General/consultants/<role>/.
 * Also writes notice-start-of-work.html for each catalog appointment role, and
 * architect-only plot-area-certificate.html (moved off Document Checklist).
 * Appointment/acceptance HTML are maintained as copies in the same folders.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..", "html", "General", "consultants");

/** Default letterheaded-form rhythm (Notice, etc.). */
const CSS_LH = "1.5";
/** Supervision + Architect PAC (pipeline .letter-dense) — same lh as appointment letters. */
const CSS_LH_DENSE = "1.5";

function buildCss(lineHeight) {
  const note =
    lineHeight === CSS_LH_DENSE
      ? "Match pipeline letter typography: 11pt / lh 1.5 (letter-dense)."
      : "Match pipeline letter typography: 11pt / lh 1.5, Word-style inter-word justify.";
  return `
@page { size:A4; margin:17mm; }
*{box-sizing:border-box}
/* ${note} */
body{margin:0;background:#fff;color:#111;font-family:"Times New Roman",Times,serif;font-size:11pt;line-height:${lineHeight}}
.page{width:210mm;min-height:0;margin:14px auto;background:#fff;padding:17mm}
.form-title{text-align:center;font-weight:bold;text-decoration:underline;font-size:11pt;margin:0 0 1px;line-height:${lineHeight}}
.annexure{text-align:center;font-weight:bold;margin:0;line-height:${lineHeight};font-size:11pt}
.bold{font-weight:bold}
.value-bold{font-weight:bold}
.cc-label{font-weight:normal}
:root,body,.page{--letter-lead-col:0.6in}
.to-block{margin:0 0 1px}
.to-block .to-label{margin:0;padding:0;line-height:${lineHeight};text-align:left}
.to-block .to-content{margin-left:var(--letter-lead-col)}
.to-block .to-content p{margin:0;padding:0;line-height:${lineHeight};font-weight:bold;text-align:left}
p{margin:0;line-height:${lineHeight};text-align:justify;text-justify:inter-word;text-align-last:left;hyphens:none}
.body-indent{text-indent:0.5in;text-align:justify;text-justify:inter-word;text-align-last:left;hyphens:none;line-height:${lineHeight}}
.meta-table{border-collapse:collapse;width:100%;table-layout:auto;margin:0 0 1px}
.subject-reference-table{border-collapse:collapse;width:100%;table-layout:fixed;margin:0 0 1px}
.meta-table td,.subject-reference-table td{padding:0.15em 0;vertical-align:top;line-height:${lineHeight};font-size:10pt}
.meta-table .lbl{width:1%;white-space:nowrap;padding-right:6px;font-weight:normal;font-size:10pt;text-align:right}
.subject-reference-table .sr-label{width:var(--letter-lead-col);min-width:var(--letter-lead-col);max-width:var(--letter-lead-col);white-space:nowrap;padding-right:0;font-weight:normal;font-size:10pt;text-align:left;box-sizing:border-box}
.meta-table .meta-colon{width:10px;text-align:center;font-weight:normal;white-space:nowrap;padding:0.15em 4px}
.meta-table td:last-child,.subject-reference-table .sr-value{text-align:left;word-break:break-word;overflow-wrap:anywhere}
.closing{margin-top:0}
.closing>p{margin:0;line-height:${lineHeight};text-align:left}
.sig{margin-top:0}
.sig>p{margin:0;line-height:${lineHeight};text-align:left}
.sig .signer-role{margin:0;font-weight:bold;line-height:${lineHeight};text-align:left}
.sig .architect-block .meta-line,.sig .consultant-block .meta-line{margin:0;line-height:${lineHeight};text-align:left}
.sig .meta-label{font-weight:normal}
.cc{margin-top:${lineHeight === CSS_LH_DENSE ? "1em" : "0"}}
.closing>.cc{margin-top:${lineHeight === CSS_LH_DENSE ? "1em" : "0"}}
.cc p{margin:0;line-height:${lineHeight};text-align:left}
.dsc-stamp-slot{width:180px;height:60px;margin:2px 0}
.dsc-stamp-slot--owner,.dsc-stamp-slot--consultant{margin-top:2px;margin-bottom:2px}
.form-subtitle{text-align:center;font-size:10pt;margin:0 0 2px;line-height:${lineHeight}}
@media print{body{background:#fff}.page{width:auto;min-height:auto;margin:0;padding:0}}
`.trim();
}

const CSS = buildCss(CSS_LH);
const CSS_DENSE = buildCss(CSS_LH_DENSE);

const vb = (t) => `<span class="value-bold">${t}</span>`;
const dscSlot = () => `<div class="dsc-stamp-slot" aria-hidden="true"></div>`;
const signerRow = (label, valueHtml, { trClass = "", colon = ":" } = {}) => {
  const cls = trClass ? ` class="${trClass}"` : "";
  return `<tr${cls}><td class="field-label">${label}</td><td class="field-colon">${colon}</td><td class="field-value">${valueHtml}</td></tr>`;
};
const architectSignerBlock = (opts = {}) => {
  const addr = opts.includeAddress
    ? signerRow(
        "Address",
        `${vb("{{ARCHITECT_ADDRESS_LINE_1}}")}<br>${vb("{{ARCHITECT_ADDRESS_LINE_2}}")}<br>${vb("{{ARCHITECT_ADDRESS_LINE_3}}")}`
      )
    : "";
  const dateRow = signerRow("Date", vb("{{LETTER_DATE}}"), {
    trClass: "architect-sign-date",
  });
  const roleRow = signerRow(
    "",
    `<span class="signer-role">${vb("{{ARCHITECT_OR_LS_ROLE}}")}</span>`,
    { trClass: "signer-role-row", colon: "" }
  );
  return `<div class="architect-block">
<table class="label-value-table signer-details">
${roleRow}
${signerRow("Name", vb("{{ARCHITECT_LS_NAME}}"))}
${signerRow("Entity Name", vb("{{CONSULTANT_FIRM}}"))}
${signerRow("{{ARCHITECT_OR_LS_REG_LABEL}}", vb("{{ARCHITECT_LS_REG_NO}}"))}
${signerRow("Valid upto", vb("{{ARCHITECT_LS_VALIDITY}}"))}
${addr}
${dateRow}
</table>
</div>`;
};
const architectFirmSignClosing = (opts = {}) => `<div class="closing">
<p class="closing-line">Yours Faithfully,</p>
<div class="sig">
<p>For ${vb("{{CONSULTANT_FIRM}}")},</p>
<div class="dsc-stamp-slot dsc-stamp-slot--consultant" aria-hidden="true"></div>
${architectSignerBlock(opts)}
</div>
</div>`;
const consultantSignerBlock = (roleLabel, nameToken) => `<div class="consultant-block">
<table class="label-value-table signer-details">
${signerRow("", `<span class="signer-role">${roleLabel}</span>`, { trClass: "signer-role-row", colon: "" })}
${signerRow("Name", vb(nameToken))}
${signerRow("Entity Name", vb("{{CONSULTANT_FIRM}}"))}
${signerRow("Reg. No.", vb("{{REG_NO}}"))}
${signerRow("Valid upto", vb("{{VALIDITY}}"))}
${signerRow("Date", vb("{{LETTER_DATE}}"), { trClass: "architect-sign-date" })}
</table>
</div>`;
const closing = (sigInner, cc) => `<div class="closing">
<div class="sig">
${sigInner}
</div>
${cc}
</div>`;
const bpToBlock = () => `<div class="to-block">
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
const metaRow = (label, value) =>
  `<tr><td class="lbl">${label}</td><td class="meta-colon">:</td><td>${value}</td></tr>`;
const metaTable = () => `<table class="meta-table">
${metaRow("Full Particular of the work", vb("{{PROJECT_TITLE}}"))}
${metaRow("Plot No./ C.S. No./ C.T.S. No. / F.P No.", `${vb("{{PLOT_NO}}")} / ${vb("{{CS_NO}}")} / ${vb("{{CTS_NO}}")} / ${vb("{{FP_NO}}")}`)}
${metaRow("Division/ Village/ T.P. Scheme No.", `${vb("{{DIVISION}}")} / ${vb("{{VILLAGE}}")} / ${vb("{{TPS_NO}}")}`)}
${metaRow("Type of Development", vb("{{TYPE_OF_DEVELOPMENT}}"))}
${metaRow("Road Name", vb("{{PROPERTY_ADDRESS}}"))}
${metaRow("Ward", vb("{{WARD}}"))}
</table>`;
const plotAreaMetaTable = () => `<table class="meta-table meta-labels-left">
${metaRow("Full Particular of the work", vb("{{PROJECT_TITLE}}"))}
${metaRow("Plot No./ C.S. No./ C.T.S. No. / F.P No.", `${vb("{{PLOT_NO}}")} / ${vb("{{CS_NO}}")} / ${vb("{{CTS_NO}}")} / ${vb("{{FP_NO}}")}`)}
${metaRow("Division/ Village/ T.P. Scheme No.", `${vb("{{DIVISION}}")} / ${vb("{{VILLAGE}}")} / ${vb("{{TPS_NO}}")}`)}
${metaRow("Ward", vb("{{WARD}}"))}
${metaRow("Name of Owner", vb("{{CLIENT_NAME}}"))}
${metaRow("Reference", vb(`Building Proposal File No. {{FILE_NO}}`))}
</table>`;
const subjectReference = (subjectHtml, refHtml) => `<table class="subject-reference-table">
<tr><td class="sr-label">Subject:</td><td class="sr-value">${subjectHtml}</td></tr>
<tr><td class="sr-label">Reference:</td><td class="sr-value">${refHtml}</td></tr>
</table>`;
const wrap = (title, body, opts = {}) => {
  const dense = Boolean(opts.dense);
  const css = dense ? CSS_DENSE : CSS;
  const pageClass = dense ? "page letter-dense" : "page";
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<style>
${css}
</style>
</head>
<body>
<main class="${pageClass}">
${body}
</main>
</body>
</html>
`;
};

const roles = [
  { slug: "architect", title: "Architect", kind: "architect" },
  { slug: "licensed-surveyor", title: "Licensed Surveyor", kind: "architect" },
  {
    slug: "structural-engineer",
    title: "Structural Engineer",
    nameToken: "{{STRUCTURAL_ENGINEER}}",
    annexure: "ANNEXURE–5",
    kind: "dated",
    actAs: "the Consulting Structural Engineer",
    extra:
      "I further confirm that the structural design and calculations shall be in conformity with the provisions of I.S. Code nos. 1875, 1893 &amp; 4326 taking into consideration the Seismic Forces etc. as required by the planning authority.",
  },
  {
    slug: "plumber",
    title: "Licensed Plumber",
    nameToken: "{{LICENSED_PLUMBER}}",
    annexure: "ANNEXURE–6",
    kind: "plumber",
    actAs: "Licensed Plumber",
  },
  {
    slug: "site-supervisor",
    title: "Site Supervisor",
    nameToken: "{{SITE_SUPERVISOR}}",
    annexure: "ANNEXURE–6",
    kind: "dated",
    actAs: "the Site Supervisor",
    extra:
      "I further confirm that the workmanship and material quality and material testing shall be in conformity with the provisions of I.S. standards and the development work shall be as per approved plans and the structural design etc.",
  },
  {
    slug: "fire-safety-consultant",
    title: "Fire Safety Consultant",
    nameToken: "{{FIRE_SAFETY_CONSULTANT}}",
    annexure: "ANNEXURE–6",
    kind: "dated",
    actAs: "Fire Safety Consultant",
  },
  {
    slug: "me-consultant",
    title: "M&E Consultant",
    nameToken: "{{ME_CONSULTANT}}",
    annexure: "ANNEXURE–6",
    kind: "dated",
    actAs: "M&amp;E Consultant",
  },
  {
    slug: "landscape-consultant",
    title: "Landscape Consultant",
    nameToken: "{{CONSULTANT_NAME}}",
    annexure: "ANNEXURE–6",
    kind: "dated",
    actAs: "Landscape Consultant",
  },
  {
    slug: "geotechnical-consultant",
    title: "Geotechnical Consultant",
    nameToken: "{{CONSULTANT_NAME}}",
    annexure: "ANNEXURE–6",
    kind: "dated",
    actAs: "Geotechnical Consultant",
  },
  {
    slug: "environmental-consultant",
    title: "Environmental Consultant",
    nameToken: "{{CONSULTANT_NAME}}",
    annexure: "ANNEXURE–6",
    kind: "dated",
    actAs: "Environmental Consultant",
  },
  {
    slug: "town-planner",
    title: "Town Planner",
    nameToken: "{{CONSULTANT_NAME}}",
    annexure: "ANNEXURE–6",
    kind: "dated",
    actAs: "Town Planner",
  },
  {
    slug: "pmc-project-manager",
    title: "PMC / Project Manager",
    nameToken: "{{CONSULTANT_NAME}}",
    annexure: "ANNEXURE–6",
    kind: "dated",
    actAs: "PMC / Project Manager",
  },
  {
    slug: "parking-consultant",
    title: "Parking Consultant",
    nameToken: "{{TRAFFIC_PARKING_CONSULTANT}}",
    annexure: "ANNEXURE–6",
    kind: "dated",
    actAs: "Parking Consultant",
  },
  {
    slug: "rainwater-consultant",
    title: "Rainwater Consultant",
    nameToken: "{{CONSULTANT_NAME}}",
    annexure: "ANNEXURE–6",
    kind: "dated",
    actAs: "Rainwater Consultant",
  },
  {
    slug: "horticulturist",
    title: "Horticulturist",
    nameToken: "{{HORTICULTURIST}}",
    annexure: "ANNEXURE–6",
    kind: "dated",
    actAs: "Horticulturist",
  },
];

function architectBody() {
  return `
<div class="annexure">ANNEXURE 2</div>
<div class="form-title">FORM OF SUPERVISION ACCEPTANCE</div>
${bpToBlock()}
${subjectReference(vb("Acceptance of Supervision"), `Proposal File No. ${vb("{{FILE_NO}}")}`)}
<p>Dear Sir,</p>
<p class="body-indent">The development work of the</p>
${metaTable()}
<p class="body-indent">will be carried out under my supervision. All the materials (type and grade) and the workmanship of the work will generally tally with the general specifications submitted along with the plans and the work will be carried out according to the sanctioned plans. I shall be responsible for the execution of the work in all respects.</p>
<p class="body-indent">This is for your information &amp; record please.</p>
<p class="closing-line">Thanking you,</p>
${closing(
  `${dscSlot()}
${architectSignerBlock()}`,
  `<div class="cc">
<p><span class="cc-label">C.C. to:</span>&nbsp;&nbsp;<span class="bold">{{OWNER_OR_DEVELOPER}}</span></p>
<p>${vb("{{APPLICANT_NAME}}")},</p>
<p>${vb("{{OWNER_FIRM}}")}</p>
<p>${vb("{{OWNER_ADDRESS_LINE_1}}")}</p>
<p>${vb("{{OWNER_ADDRESS_LINE_2}}")}</p>
<p>${vb("{{OWNER_ADDRESS_LINE_3}}")}</p>
</div>`
)}
`;
}

function consultantBody(r) {
  // Same form as Architect (FORM OF SUPERVISION ACCEPTANCE); only annexure + signer differ.
  return `
<div class="annexure">${r.annexure}</div>
<div class="form-title">FORM OF SUPERVISION ACCEPTANCE</div>
${bpToBlock()}
${subjectReference(vb("Acceptance of Supervision"), `Proposal File No. ${vb("{{FILE_NO}}")}`)}
<p>Dear Sir,</p>
<p class="body-indent">The development work of the</p>
${metaTable()}
<p class="body-indent">will be carried out under my supervision. All the materials (type and grade) and the workmanship of the work will generally tally with the general specifications submitted along with the plans and the work will be carried out according to the sanctioned plans. I shall be responsible for the execution of the work in all respects.</p>
<p class="body-indent">This is for your information &amp; record please.</p>
<p class="closing-line">Thanking you,</p>
${closing(
  `${dscSlot()}
${consultantSignerBlock(r.title, r.nameToken)}`,
  `<div class="cc">
<p><span class="cc-label">C.C. to:</span>&nbsp;&nbsp;<span class="bold">{{OWNER_OR_DEVELOPER}}</span></p>
<p>${vb("{{APPLICANT_NAME}}")},</p>
<p>${vb("{{OWNER_FIRM}}")}</p>
<p>${vb("{{OWNER_ADDRESS_LINE_1}}")}</p>
<p>${vb("{{OWNER_ADDRESS_LINE_2}}")}</p>
<p>${vb("{{OWNER_ADDRESS_LINE_3}}")}</p>
</div>`
)}
`;
}

function plotAreaCertificateBody() {
  return `
<div class="annexure">ANNEXURE 3</div>
<div class="form-title">PLOT AREA CERTIFICATE</div>
<p class="pac-date">Date: ${vb("{{LETTER_DATE}}")}</p>
${bpToBlock()}
<p class="pac-subject">Subject: ${vb("Proposed development on plot")}</p>
${plotAreaMetaTable()}
<p>Sir,</p>
<p class="body-indent">I have submitted a proposal on behalf of my/our client ${vb("{{CLIENT_HONORIFIC}}")} ${vb("{{CLIENT_NAME}}")} for the proposed development on the above referred plot. The area of the plot is ${vb("{{PLOT_AREA}}")} sq. m as per the P.R. Cards obtained from city Survey office dated ${vb("{{DATE_OF_PRC}}")}. In order to verify the plot area, I/We have carried out the survey of the said plot through our staff to ascertain correctness of the area mentioned in the Property Register Card. The said survey has been carried out on the basis of the boundaries of the plot shown by the Owner/Client. The said area as per the survey now works out to ${vb("{{PLOT_AREA}}")} sq. m and F.S.I. is claimed for the plot area ${vb("{{PLOT_AREA}}")} sq. m</p>
${closing(
  `<p>For ${vb("{{CONSULTANT_FIRM}}")},</p>
${dscSlot()}
${architectSignerBlock()}`,
  ""
)}`;
}

for (const r of roles) {
  const dir = path.join(ROOT, r.slug);
  await mkdir(dir, { recursive: true });
  const title = `Supervision Memo Of ${r.title}`;
  const body = r.kind === "architect" ? architectBody() : consultantBody(r);
  await writeFile(
    path.join(dir, "supervision-memo.html"),
    wrap(title, body, { dense: true }),
    "utf8"
  );
  console.log("wrote", path.join("General/consultants", r.slug, "supervision-memo.html"));
}

/** Notice is signed by this consultant pack’s role (not the owner). */
function noticeStartOfWorkBody(r) {
  const isArchitect = r.kind === "architect";
  const supervision = isArchitect
    ? `under the supervision of ${vb("{{ARCHITECT_LS_NAME}}")}, ${vb("{{ARCHITECT_OR_LS_ROLE}}")}, License No. ${vb("{{ARCHITECT_LS_REG_NO}}")}`
    : `under the supervision of ${vb(r.nameToken)}, ${r.title}, License No. ${vb("{{REG_NO}}")}`;
  const roleLabel = isArchitect ? vb("{{ARCHITECT_OR_LS_ROLE}}") : r.title;
  const nameTok = isArchitect ? vb("{{ARCHITECT_LS_NAME}}") : vb(r.nameToken);
  const addr1 = isArchitect
    ? vb("{{ARCHITECT_ADDRESS_LINE_1}}")
    : vb("{{CONSULTANT_ADDRESS_LINE1}}");
  const addr2 = isArchitect
    ? vb("{{ARCHITECT_ADDRESS_LINE_2}}")
    : vb("{{CONSULTANT_ADDRESS_LINE2}}");
  const addr3 = isArchitect
    ? vb("{{ARCHITECT_ADDRESS_LINE_3}}")
    : vb("{{CONSULTANT_ADDRESS_LINE3}}");
  const legacyNoticeClosing = `<div class="closing">
<p class="closing-line">Yours faithfully,</p>
<div class="sig">
<div class="dsc-stamp-slot dsc-stamp-slot--consultant" aria-hidden="true"></div>
<p>Name of the ${roleLabel}: ${nameTok}</p>
<p>Address of ${roleLabel}: ${addr1}</p>
<p>${addr2}</p>
<p>${addr3}</p>
<p>Date: ${vb("{{LETTER_DATE}}")}</p>
</div>
</div>`;
  return `
<div class="annexure">ANNEXURE 13</div>
<div class="form-subtitle">[Regulations No.11(2) and Section 347(i)(a) of the Mumbai Municipal Corporation Act, 1888]</div>
<div class="form-title">Form of Notice for Start of Work</div>
${bpToBlock()}
<p>Sir,</p>
<p class="body-indent">The development work/erection/re-erection/demolition or material alteration in/of Building No. ${vb("{{BUILDING_NO}}")} on/in ${vb("{{PLOT_CS_CTS_NO}}")} ${vb("{{VILLAGE_DIVISION}}")} situated at ${vb("{{PROPERTY_ADDRESS}}")} Ward ${vb("{{WARD}}")} will start on ${vb("{{WORK_START_DATE}}")} in accordance with your permission No. ${vb("{{FILE_NO}}")} dated ${vb("{{LAST_APPROVAL_NO}}")}, ${supervision} and in accordance with the plans sanctioned.</p>
${isArchitect ? architectFirmSignClosing({ includeAddress: true }) : legacyNoticeClosing}
`;
}

/** Roles that have an active appointment_letter catalog type (not parking/rainwater/hort). */
const noticeRoles = roles.filter((r) =>
  [
    "architect",
    "licensed-surveyor",
    "structural-engineer",
    "plumber",
    "site-supervisor",
    "fire-safety-consultant",
    "me-consultant",
    "landscape-consultant",
    "geotechnical-consultant",
    "environmental-consultant",
    "town-planner",
    "pmc-project-manager",
  ].includes(r.slug)
);

for (const r of noticeRoles) {
  const dir = path.join(ROOT, r.slug);
  await mkdir(dir, { recursive: true });
  await writeFile(
    path.join(dir, "notice-start-of-work.html"),
    wrap("Form of Notice for Start of Work", noticeStartOfWorkBody(r), {
      dense: r.kind === "architect",
    }),
    "utf8"
  );
  console.log("wrote", path.join("General/consultants", r.slug, "notice-start-of-work.html"));
}

{
  const dir = path.join(ROOT, "architect");
  await mkdir(dir, { recursive: true });
  await writeFile(
    path.join(dir, "plot-area-certificate.html"),
    wrap("Plot Area Certificate", plotAreaCertificateBody(), { dense: true }),
    "utf8"
  );
  console.log("wrote", "General/consultants/architect/plot-area-certificate.html");
}
