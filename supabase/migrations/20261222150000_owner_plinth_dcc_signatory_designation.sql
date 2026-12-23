-- Owner Plinth + Development Completion: signer role uses the designation
-- mapped from entity_type instead of Owner / Developer.
DELETE FROM public.application_document_placeholders adp
USING public.application_documents d
WHERE adp.document_id = d.id
  AND d.slug IN ('owner_plinth_completion', 'owner_development_completion')
  AND adp.placeholder_id = 'owner_or_developer';

INSERT INTO public.application_document_placeholders
  (document_id, placeholder_id, required, sort_order, section_label)
SELECT d.id, 'signatory_designation', false, 200, 'Client'
FROM public.application_documents d
WHERE d.slug IN ('owner_plinth_completion', 'owner_development_completion')
ON CONFLICT (document_id, placeholder_id) DO UPDATE SET
  section_label = EXCLUDED.section_label,
  sort_order = EXCLUDED.sort_order;
