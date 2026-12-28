-- AAI Site Elevation and Site Coordinates: Site Supervisor letterhead + roster name.

UPDATE public.application_documents
SET
  show_letterhead = true,
  letterhead_source = 'consultant',
  updated_at = now()
WHERE slug = 'nocas_site_elevation_coordinates';

INSERT INTO public.application_document_placeholders
  (document_id, placeholder_id, required, sort_order, section_label)
SELECT d.id, 'site_supervisor', false, 300, 'Site Supervisor'
FROM public.application_documents d
WHERE d.slug = 'nocas_site_elevation_coordinates'
ON CONFLICT (document_id, placeholder_id) DO UPDATE SET
  section_label = EXCLUDED.section_label,
  sort_order = EXCLUDED.sort_order,
  required = EXCLUDED.required;
