-- Owner Plinth + Development Completion: entity name is the first Address line.
INSERT INTO public.application_document_placeholders
  (document_id, placeholder_id, required, sort_order, section_label)
SELECT d.id, 'owner_firm', false, 215, 'Client'
FROM public.application_documents d
WHERE d.slug IN ('owner_plinth_completion', 'owner_development_completion')
ON CONFLICT (document_id, placeholder_id) DO UPDATE SET
  section_label = EXCLUDED.section_label,
  sort_order = EXCLUDED.sort_order;