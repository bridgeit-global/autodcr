-- Annexure III owner closing prints the mapped designated signer.
INSERT INTO public.application_document_placeholders
  (document_id, placeholder_id, required, sort_order, section_label)
SELECT d.id, 'signatory_designation', false, 62, 'Client'
FROM public.application_documents d
WHERE d.slug = 'annexure_iii'
ON CONFLICT (document_id, placeholder_id) DO UPDATE SET
  section_label = EXCLUDED.section_label,
  sort_order = EXCLUDED.sort_order,
  required = EXCLUDED.required;
