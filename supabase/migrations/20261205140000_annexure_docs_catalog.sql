-- Annexure Docs: u/s 342 miscellaneous proposal checklist + architect certification +
-- applicant indemnity (catalog only, no TypeScript).
-- HTML: annexure/annexure-i.html, annexure-ii.html, annexure-iii.html

INSERT INTO public.application_types
  (slug, department, application_title, description, category,
   applicant_type, planning_authorities, requires_roster_match,
   sort_order, icon_key, is_active)
VALUES
  (
    'annexure_docs',
    'Annexure Docs',
    'Annexure Docs',
    'Annexure I checklist, Annexure II architect certification, and Annexure III applicant indemnity for miscellaneous proposals u/s 342',
    'department_permission',
    NULL,
    '{}'::text[],
    false,
    200,
    'document',
    true
  )
ON CONFLICT (slug) DO UPDATE SET
  department = EXCLUDED.department,
  application_title = EXCLUDED.application_title,
  description = EXCLUDED.description,
  category = EXCLUDED.category,
  planning_authorities = EXCLUDED.planning_authorities,
  requires_roster_match = EXCLUDED.requires_roster_match,
  sort_order = EXCLUDED.sort_order,
  icon_key = EXCLUDED.icon_key,
  is_active = true,
  updated_at = now();

-- Applicant age (Annexure III blank) — letter-field only
INSERT INTO public.placeholders
  (id, token, legacy_token, label, source_table, source_column, ui_group)
VALUES
  (
    'applicant_age',
    '{{APPLICANT_AGE}}',
    NULL,
    'Applicant age (years)',
    'computed',
    NULL,
    'client'
  )
ON CONFLICT (id) DO UPDATE SET
  token = EXCLUDED.token,
  label = EXCLUDED.label,
  source_table = EXCLUDED.source_table,
  source_column = EXCLUDED.source_column,
  ui_group = EXCLUDED.ui_group;

-- Shared type-level placeholders
INSERT INTO public.application_type_placeholders
  (application_type_id, placeholder_id, required, sort_order)
SELECT t.id, v.placeholder_id, false, v.sort_order
FROM public.application_types t
CROSS JOIN (
  VALUES
    ('ward', 10),
    ('suburb', 20),
    ('bp_organisation', 30),
    ('bp_address_line_1', 40),
    ('bp_address_line_2', 50),
    ('bp_address_line_3', 60),
    ('file_no', 70),
    ('project_title', 80),
    ('plot_no', 90),
    ('plot_cs_cts_no', 95),
    ('cs_no', 100),
    ('cts_no', 110),
    ('fp_no', 120),
    ('village', 130),
    ('division', 140),
    ('village_division', 145),
    ('tps_no', 150),
    ('property_address', 160),
    ('type_of_development', 170),
    ('letter_date', 180),
    ('last_approval_no', 185),
    ('city', 190),
    ('client_name', 200),
    ('applicant_name', 210),
    ('applicant_age', 215),
    ('salutation', 220),
    ('owner_name', 230),
    ('owner_or_developer', 240),
    ('owner_firm', 250),
    ('owner_address_line_1', 260),
    ('owner_address_line_2', 270),
    ('owner_address_line_3', 280),
    ('consultant_firm', 290),
    ('architect_ls_name', 300),
    ('architect_or_ls_role', 310),
    ('architect_or_ls_reg_label', 320),
    ('architect_ls_reg_no', 330),
    ('architect_ls_validity', 340)
) AS v(placeholder_id, sort_order)
WHERE t.slug = 'annexure_docs'
ON CONFLICT (application_type_id, placeholder_id) DO UPDATE SET
  required = EXCLUDED.required,
  sort_order = EXCLUDED.sort_order;

INSERT INTO public.application_documents
  (slug, application_type_id, category, html, sign, letter_variant,
   show_letterhead, show_qrcode, letterhead_source, sort_order, is_active)
SELECT
  v.slug, t.id, v.category, v.html, v.sign, NULL,
  v.show_letterhead, false, v.letterhead_source, v.sort_order, true
FROM public.application_types t
CROSS JOIN (
  VALUES
    (
      'annexure_i',
      'Checklist (u/s 342 MMC Act)',
      'annexure/annexure-i.html',
      ARRAY['architect_or_ls']::text[],
      true,
      'architect_or_ls'::text,
      10
    ),
    (
      'annexure_ii',
      'Architect Certification',
      'annexure/annexure-ii.html',
      ARRAY['architect_or_ls']::text[],
      true,
      'architect_or_ls'::text,
      20
    ),
    (
      'annexure_iii',
      'Applicant Indemnity-cum-Undertaking',
      'annexure/annexure-iii.html',
      ARRAY['owner']::text[],
      true,
      'owner'::text,
      30
    )
) AS v(slug, category, html, sign, show_letterhead, letterhead_source, sort_order)
WHERE t.slug = 'annexure_docs'
ON CONFLICT (slug) DO UPDATE SET
  application_type_id = EXCLUDED.application_type_id,
  category = EXCLUDED.category,
  html = EXCLUDED.html,
  sign = EXCLUDED.sign,
  letter_variant = EXCLUDED.letter_variant,
  show_letterhead = EXCLUDED.show_letterhead,
  show_qrcode = EXCLUDED.show_qrcode,
  letterhead_source = EXCLUDED.letterhead_source,
  sort_order = EXCLUDED.sort_order,
  is_active = true,
  updated_at = now();

-- Annexure I — architect checklist (signer fields)
INSERT INTO public.application_document_placeholders
  (document_id, placeholder_id, required, sort_order, section_label)
SELECT d.id, v.placeholder_id, false, v.sort_order, v.section_label
FROM public.application_documents d
CROSS JOIN (
  VALUES
    ('letter_date', 10, 'Date'),
    ('consultant_firm', 20, 'Consultant'),
    ('architect_or_ls_role', 30, 'Consultant'),
    ('architect_ls_name', 40, 'Consultant'),
    ('architect_or_ls_reg_label', 50, 'Consultant'),
    ('architect_ls_reg_no', 60, 'Consultant'),
    ('architect_ls_validity', 70, 'Consultant')
) AS v(placeholder_id, sort_order, section_label)
WHERE d.slug = 'annexure_i'
ON CONFLICT (document_id, placeholder_id) DO UPDATE SET
  section_label = EXCLUDED.section_label,
  sort_order = EXCLUDED.sort_order,
  required = EXCLUDED.required;

-- Annexure II — architect certification
INSERT INTO public.application_document_placeholders
  (document_id, placeholder_id, required, sort_order, section_label)
SELECT d.id, v.placeholder_id, false, v.sort_order, v.section_label
FROM public.application_documents d
CROSS JOIN (
  VALUES
    ('letter_date', 10, 'Date'),
    ('project_title', 20, 'Subject'),
    ('last_approval_no', 30, 'Reference'),
    ('consultant_firm', 40, 'Consultant'),
    ('architect_or_ls_role', 50, 'Consultant'),
    ('architect_ls_name', 60, 'Consultant'),
    ('architect_or_ls_reg_label', 70, 'Consultant'),
    ('architect_ls_reg_no', 80, 'Consultant'),
    ('architect_ls_validity', 90, 'Consultant')
) AS v(placeholder_id, sort_order, section_label)
WHERE d.slug = 'annexure_ii'
ON CONFLICT (document_id, placeholder_id) DO UPDATE SET
  section_label = EXCLUDED.section_label,
  sort_order = EXCLUDED.sort_order,
  required = EXCLUDED.required;

-- Annexure III — applicant indemnity
INSERT INTO public.application_document_placeholders
  (document_id, placeholder_id, required, sort_order, section_label)
SELECT d.id, v.placeholder_id, false, v.sort_order, v.section_label
FROM public.application_documents d
CROSS JOIN (
  VALUES
    ('letter_date', 10, 'Date'),
    ('city', 20, 'Date'),
    ('project_title', 30, 'Subject'),
    ('file_no', 40, 'Reference'),
    ('salutation', 50, 'Client'),
    ('applicant_name', 60, 'Client'),
    ('applicant_age', 70, 'Client'),
    ('owner_address_line_1', 80, 'Client'),
    ('owner_address_line_2', 90, 'Client'),
    ('owner_address_line_3', 100, 'Client')
) AS v(placeholder_id, sort_order, section_label)
WHERE d.slug = 'annexure_iii'
ON CONFLICT (document_id, placeholder_id) DO UPDATE SET
  section_label = EXCLUDED.section_label,
  sort_order = EXCLUDED.sort_order,
  required = EXCLUDED.required;
