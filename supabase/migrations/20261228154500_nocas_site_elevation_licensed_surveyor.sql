-- AAI Site Elevation and Site Coordinates is signed by the Licensed Surveyor - NOCAS.

DELETE FROM public.application_document_placeholders p
USING public.application_documents d
WHERE p.document_id = d.id
  AND d.slug = 'nocas_site_elevation_coordinates'
  AND p.placeholder_id = 'site_supervisor';

UPDATE public.application_document_placeholders p
SET section_label = 'Licensed Surveyor'
FROM public.application_documents d
WHERE p.document_id = d.id
  AND d.slug = 'nocas_site_elevation_coordinates'
  AND p.placeholder_id = 'consultant_firm';
