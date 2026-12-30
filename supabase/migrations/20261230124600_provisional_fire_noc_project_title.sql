-- Provisional Fire NOC fee letter: Project: line shows projects.title ({{PROJECT_TITLE}}).

INSERT INTO public.application_document_placeholders
  (document_id, placeholder_id, required, sort_order, section_label)
SELECT d.id, 'project_title', false, 70, 'Project'
FROM public.application_documents d
WHERE d.slug = 'provisional_fire_noc_fee_calculation'
ON CONFLICT (document_id, placeholder_id) DO UPDATE
SET section_label = EXCLUDED.section_label,
    sort_order = EXCLUDED.sort_order,
    required = EXCLUDED.required;

-- Plot tokens belonged to the old constructed Project sentence.
DELETE FROM public.application_document_placeholders adp
USING public.application_documents d
WHERE adp.document_id = d.id
  AND d.slug = 'provisional_fire_noc_fee_calculation'
  AND adp.placeholder_id IN (
    'plot_cs_cts_no',
    'village_division',
    'street',
    'ward'
  );
