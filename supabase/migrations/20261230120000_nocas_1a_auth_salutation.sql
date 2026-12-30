-- Undertaking 1A authorisation prints the appointed Architect's salutation (Mr. / Mrs.).

INSERT INTO public.placeholders
  (id, token, legacy_token, label, source_table, source_column, ui_group)
VALUES
  (
    'nocas_a1_auth_salutation',
    '{{NOCAS_A1_AUTH_SALUTATION}}',
    NULL,
    'Authorised person salutation',
    'computed',
    NULL,
    'consultant'
  )
ON CONFLICT (id) DO UPDATE SET
  token = EXCLUDED.token,
  label = EXCLUDED.label,
  source_table = EXCLUDED.source_table,
  source_column = EXCLUDED.source_column,
  ui_group = EXCLUDED.ui_group,
  is_active = true,
  updated_at = now();

INSERT INTO public.application_document_placeholders
  (document_id, placeholder_id, required, sort_order, section_label)
SELECT d.id, 'nocas_a1_auth_salutation', false, 215, 'Authorisation'
FROM public.application_documents d
WHERE d.slug = 'nocas_undertaking_1a'
ON CONFLICT (document_id, placeholder_id) DO UPDATE SET
  section_label = EXCLUDED.section_label,
  sort_order = EXCLUDED.sort_order,
  required = EXCLUDED.required;
