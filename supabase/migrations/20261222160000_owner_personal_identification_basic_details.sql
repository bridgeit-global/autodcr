-- Personal Identification Information:
-- Office Address and Residential Address come from the linked user's Basic Details.
-- Office Address is listed before Residential Address.

INSERT INTO public.placeholders
  (id, token, legacy_token, label, source_table, source_column, ui_group)
VALUES
  ('residential_address', '{{RESIDENTIAL_ADDRESS}}', NULL, 'Residential address', 'computed', NULL, 'client')
ON CONFLICT (id) DO UPDATE SET
  token = EXCLUDED.token,
  label = EXCLUDED.label,
  is_active = true,
  updated_at = now();

DELETE FROM public.application_document_placeholders adp
USING public.application_documents d
WHERE adp.document_id = d.id
  AND d.slug = 'owner_personal_identification_information'
  AND adp.placeholder_id IN (
    'owner_address_line_1',
    'owner_address_line_2',
    'owner_address_line_3',
    'communication_address'
  );

INSERT INTO public.application_document_placeholders
  (document_id, placeholder_id, required, sort_order, section_label)
SELECT d.id, v.placeholder_id, false, v.sort_order, 'Person'
FROM public.application_documents d
CROSS JOIN (
  VALUES
    ('office_address', 220),
    ('residential_address', 230)
) AS v(placeholder_id, sort_order)
WHERE d.slug = 'owner_personal_identification_information'
ON CONFLICT (document_id, placeholder_id) DO UPDATE SET
  section_label = EXCLUDED.section_label,
  sort_order = EXCLUDED.sort_order;
