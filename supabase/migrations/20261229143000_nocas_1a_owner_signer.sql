-- Undertaking 1A signer prints owner firm and mapped designation (For {{OWNER_FIRM}}, / {{SIGNATORY_DESIGNATION}}).

INSERT INTO public.application_document_placeholders
  (document_id, placeholder_id, required, sort_order, section_label)
SELECT d.id, v.placeholder_id, false, v.sort_order, v.section_label
FROM public.application_documents d
CROSS JOIN (
  VALUES
    ('owner_firm', 31, 'Applicant'),
    ('signatory_designation', 32, 'Applicant')
) AS v(placeholder_id, sort_order, section_label)
WHERE d.slug = 'nocas_undertaking_1a'
ON CONFLICT (document_id, placeholder_id) DO UPDATE SET
  section_label = EXCLUDED.section_label,
  sort_order = EXCLUDED.sort_order,
  required = EXCLUDED.required;
