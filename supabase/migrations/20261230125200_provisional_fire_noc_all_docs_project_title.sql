-- Provisional Fire NOC: Area Certificate + Building Details Form print {{PROJECT_TITLE}}
-- on the Project: line, same as appointment letters.

INSERT INTO public.application_document_placeholders
  (document_id, placeholder_id, required, sort_order, section_label)
SELECT d.id, v.placeholder_id, false, v.sort_order, v.section_label
FROM public.application_documents d
CROSS JOIN (
  VALUES
    ('project_title', 70, 'Project')
) AS v(placeholder_id, sort_order, section_label)
WHERE d.slug = 'provisional_fire_noc_area_certificate'
ON CONFLICT (document_id, placeholder_id) DO UPDATE
SET section_label = EXCLUDED.section_label,
    sort_order = EXCLUDED.sort_order,
    required = EXCLUDED.required;

-- Plot tokens remain for the certificate body; they are no longer the Project: line.
UPDATE public.application_document_placeholders adp
SET section_label = 'Plot',
    sort_order = CASE adp.placeholder_id
      WHEN 'plot_cs_cts_no' THEN 75
      WHEN 'village_division' THEN 80
      WHEN 'street' THEN 85
      WHEN 'ward' THEN 90
      ELSE adp.sort_order
    END
FROM public.application_documents d
WHERE adp.document_id = d.id
  AND d.slug = 'provisional_fire_noc_area_certificate'
  AND adp.placeholder_id IN (
    'plot_cs_cts_no',
    'village_division',
    'street',
    'ward'
  );

INSERT INTO public.application_document_placeholders
  (document_id, placeholder_id, required, sort_order, section_label)
SELECT d.id, v.placeholder_id, false, v.sort_order, v.section_label
FROM public.application_documents d
CROSS JOIN (
  VALUES
    ('project_title', 5, 'Project'),
    ('planning_authority', 6, 'Reference'),
    ('proposal_number', 7, 'Reference')
) AS v(placeholder_id, sort_order, section_label)
WHERE d.slug = 'provisional_fire_noc_building_details'
ON CONFLICT (document_id, placeholder_id) DO UPDATE
SET section_label = EXCLUDED.section_label,
    sort_order = EXCLUDED.sort_order,
    required = EXCLUDED.required;
