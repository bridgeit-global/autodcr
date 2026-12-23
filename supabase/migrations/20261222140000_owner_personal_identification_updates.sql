-- Personal Identification Information:
-- remove the duplicate entity PAN field and show the signatory designation in Person.
DELETE FROM public.application_document_placeholders adp
USING public.application_documents d
WHERE adp.document_id = d.id
  AND d.slug = 'owner_personal_identification_information'
  AND adp.placeholder_id = 'entity_pan';

INSERT INTO public.application_document_placeholders
  (document_id, placeholder_id, required, sort_order, section_label)
SELECT d.id, 'signatory_designation', false, 205, 'Person'
FROM public.application_documents d
WHERE d.slug = 'owner_personal_identification_information'
ON CONFLICT (document_id, placeholder_id) DO UPDATE SET
  section_label = EXCLUDED.section_label,
  sort_order = EXCLUDED.sort_order;
