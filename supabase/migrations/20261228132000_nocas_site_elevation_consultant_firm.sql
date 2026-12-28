-- Site Elevation closing prints For {{CONSULTANT_FIRM}}, resolved from the Site Supervisor roster.

INSERT INTO public.application_document_placeholders
  (document_id, placeholder_id, required, sort_order, section_label)
SELECT d.id, 'consultant_firm', false, 290, 'Site Supervisor'
FROM public.application_documents d
WHERE d.slug = 'nocas_site_elevation_coordinates'
ON CONFLICT (document_id, placeholder_id) DO UPDATE SET
  section_label = EXCLUDED.section_label,
  sort_order = EXCLUDED.sort_order,
  required = EXCLUDED.required;
