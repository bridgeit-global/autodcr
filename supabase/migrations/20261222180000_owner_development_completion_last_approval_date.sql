-- Owner Development Completion Certificate: rename last approval number to last approval date.

INSERT INTO public.placeholders
  (id, token, legacy_token, label, source_table, source_column, ui_group, is_active)
VALUES
  ('last_approval_date', '{{LAST_APPROVAL_DATE}}', NULL, 'Last approval date', 'computed', NULL, 'reference', true)
ON CONFLICT (id) DO UPDATE SET
  token = EXCLUDED.token,
  label = EXCLUDED.label,
  ui_group = EXCLUDED.ui_group,
  is_active = true;

DELETE FROM public.application_document_placeholders adp
USING public.application_documents d
WHERE adp.document_id = d.id
  AND d.slug = 'owner_development_completion'
  AND adp.placeholder_id = 'last_approval_no';

INSERT INTO public.application_document_placeholders
  (document_id, placeholder_id, required, sort_order, section_label)
SELECT d.id, 'last_approval_date', false, 40, 'Reference'
FROM public.application_documents d
WHERE d.slug = 'owner_development_completion'
ON CONFLICT (document_id, placeholder_id) DO UPDATE SET
  sort_order = EXCLUDED.sort_order,
  section_label = EXCLUDED.section_label;
