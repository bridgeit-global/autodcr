-- Appointment / acceptance: Project: line shows projects.title ({{PROJECT_TITLE}}).

INSERT INTO public.application_document_placeholders
  (document_id, placeholder_id, required, sort_order, section_label)
SELECT d.id, 'project_title', false, 35, 'Project'
FROM public.application_documents d
JOIN public.application_types t ON t.id = d.application_type_id
WHERE t.category = 'appointment_letter'
  AND d.letter_variant IN ('appointment', 'acceptance')
ON CONFLICT (document_id, placeholder_id) DO UPDATE
SET section_label = EXCLUDED.section_label,
    sort_order = EXCLUDED.sort_order;