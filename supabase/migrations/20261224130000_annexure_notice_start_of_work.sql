-- Annexure Docs: add Form of Notice for Start of Work (same architect form as
-- Documents of Architect). HTML: annexure/notice-start-of-work.html

UPDATE public.application_types
SET description = 'Annexure I checklist, Annexure II architect certification, Annexure III applicant indemnity, and Notice for Start of Work for miscellaneous proposals u/s 342',
    updated_at = now()
WHERE slug = 'annexure_docs';

INSERT INTO public.application_type_placeholders
  (application_type_id, placeholder_id, required, sort_order)
SELECT t.id, v.placeholder_id, false, v.sort_order
FROM public.application_types t
CROSS JOIN (
  VALUES
    ('work_start_date', 182),
    ('building_no', 186),
    ('architect_address_line_1', 350),
    ('architect_address_line_2', 360),
    ('architect_address_line_3', 370)
) AS v(placeholder_id, sort_order)
WHERE t.slug = 'annexure_docs'
ON CONFLICT (application_type_id, placeholder_id) DO UPDATE SET
  required = EXCLUDED.required,
  sort_order = EXCLUDED.sort_order;

INSERT INTO public.application_documents
  (slug, application_type_id, category, html, sign, letter_variant,
   show_letterhead, show_qrcode, letterhead_source, sort_order, is_active)
SELECT
  'annexure_notice_start_of_work',
  t.id,
  'Notice for Start of Work',
  'annexure/notice-start-of-work.html',
  ARRAY['consultant']::text[],
  NULL,
  true,
  false,
  'architect_or_ls'::text,
  40,
  true
FROM public.application_types t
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

INSERT INTO public.application_document_placeholders
  (document_id, placeholder_id, required, sort_order, section_label)
SELECT d.id, v.placeholder_id, false, v.sort_order, v.section_label
FROM public.application_documents d
CROSS JOIN (
  VALUES
    ('letter_date', 10, 'Date'),
    ('work_start_date', 20, 'Date'),
    ('file_no', 30, 'Reference'),
    ('building_no', 40, 'Reference'),
    ('last_approval_no', 50, 'Reference'),
    ('suburb', 60, 'Addressee'),
    ('bp_address_line_1', 70, 'Addressee'),
    ('bp_address_line_2', 80, 'Addressee'),
    ('bp_address_line_3', 90, 'Addressee'),
    ('plot_cs_cts_no', 100, 'Proposal'),
    ('village_division', 110, 'Proposal'),
    ('property_address', 120, 'Proposal'),
    ('ward', 130, 'Proposal'),
    ('consultant_firm', 190, 'Consultant'),
    ('architect_ls_name', 200, 'Consultant'),
    ('architect_or_ls_role', 205, 'Consultant'),
    ('architect_or_ls_reg_label', 208, 'Consultant'),
    ('architect_ls_reg_no', 210, 'Consultant'),
    ('architect_ls_validity', 220, 'Consultant'),
    ('architect_address_line_1', 300, 'Consultant'),
    ('architect_address_line_2', 310, 'Consultant'),
    ('architect_address_line_3', 320, 'Consultant')
) AS v(placeholder_id, sort_order, section_label)
WHERE d.slug = 'annexure_notice_start_of_work'
ON CONFLICT (document_id, placeholder_id) DO UPDATE SET
  section_label = EXCLUDED.section_label,
  sort_order = EXCLUDED.sort_order,
  required = EXCLUDED.required;
