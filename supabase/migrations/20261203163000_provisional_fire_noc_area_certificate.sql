-- Provisional Fire NOC: Area Certificate (CFO) — catalog document + placeholders.
-- HTML: Fire/provisional-fire-noc/area-certificate-cfo.html (sync to storage separately).

UPDATE public.application_types
SET description = 'Provisional Fire Fighting NOC — fee calculation letter, building details form, and area certificate for CFO',
    updated_at = now()
WHERE slug = 'provisional_fire_noc';

INSERT INTO public.application_documents
  (slug, application_type_id, category, html, sign, letter_variant,
   show_letterhead, show_qrcode, letterhead_source, sort_order, is_active)
SELECT
  v.slug, t.id, v.category, v.html, v.sign, NULL, v.show_letterhead, false,
  v.letterhead_source, v.sort_order, true
FROM public.application_types t
CROSS JOIN (
  VALUES
    (
      'provisional_fire_noc_area_certificate',
      'Area Certificate (CFO)',
      'Fire/provisional-fire-noc/area-certificate-cfo.html',
      ARRAY['architect_or_ls']::text[],
      true,
      'architect_or_ls',
      30
    )
) AS v(slug, category, html, sign, show_letterhead, letterhead_source, sort_order)
WHERE t.slug = 'provisional_fire_noc'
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

-- Optional “Say …” gross area figure (left-pane editable; no preview autofill).
INSERT INTO public.placeholders
  (id, token, legacy_token, label, source_table, source_column, ui_group)
VALUES
  (
    'gross_built_up_area_say_sqm',
    '{{GROSS_BUILT_UP_AREA_SAY_SQM}}',
    NULL,
    'Gross built-up area (Say, sq.m.)',
    'computed',
    NULL,
    'other'
  )
ON CONFLICT (id) DO UPDATE SET
  token = EXCLUDED.token,
  label = EXCLUDED.label,
  source_table = EXCLUDED.source_table,
  source_column = EXCLUDED.source_column,
  ui_group = EXCLUDED.ui_group;

INSERT INTO public.application_document_placeholders
  (document_id, placeholder_id, required, sort_order, section_label)
SELECT d.id, v.placeholder_id, false, v.sort_order, v.section_label
FROM public.application_documents d
CROSS JOIN (
  VALUES
    ('letter_date', 10, 'Date'),
    ('fire_officer_name', 20, 'Addressee'),
    ('fire_organisation', 30, 'Addressee'),
    ('fire_address_line_1', 40, 'Addressee'),
    ('fire_address_line_2', 50, 'Addressee'),
    ('fire_address_line_3', 60, 'Addressee'),
    ('plot_cs_cts_no', 70, 'Project'),
    ('village_division', 80, 'Project'),
    ('street', 90, 'Project'),
    ('ward', 100, 'Project'),
    ('planning_authority', 110, 'Reference'),
    ('proposal_number', 120, 'Reference'),
    ('gross_built_up_area_sqm', 130, 'Area'),
    ('gross_built_up_area_say_sqm', 140, 'Area'),
    ('fire_service_fee_amount', 150, 'Capitation'),
    ('fire_service_fee_remarks', 160, 'Capitation'),
    ('architect_ls_office', 170, 'Consultant'),
    ('architect_or_ls_role', 180, 'Consultant'),
    ('architect_ls_name', 190, 'Consultant'),
    ('architect_or_ls_reg_label', 200, 'Consultant'),
    ('architect_ls_reg_no', 210, 'Consultant')
) AS v(placeholder_id, sort_order, section_label)
WHERE d.slug = 'provisional_fire_noc_area_certificate'
ON CONFLICT (document_id, placeholder_id) DO UPDATE SET
  section_label = EXCLUDED.section_label,
  sort_order = EXCLUDED.sort_order,
  required = EXCLUDED.required;
