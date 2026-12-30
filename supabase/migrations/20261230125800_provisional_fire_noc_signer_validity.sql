-- Provisional Fire NOC signer block matches appointment: Name / Reg / Valid upto.

INSERT INTO public.application_document_placeholders
  (document_id, placeholder_id, required, sort_order, section_label)
SELECT d.id, 'architect_ls_validity', false, v.sort_order, 'Consultant'
FROM public.application_documents d
JOIN (
  VALUES
    ('provisional_fire_noc_fee_calculation', 155),
    ('provisional_fire_noc_building_details', 95),
    ('provisional_fire_noc_area_certificate', 215)
) AS v(slug, sort_order) ON d.slug = v.slug
ON CONFLICT (document_id, placeholder_id) DO UPDATE
SET section_label = EXCLUDED.section_label,
    sort_order = EXCLUDED.sort_order,
    required = EXCLUDED.required;
