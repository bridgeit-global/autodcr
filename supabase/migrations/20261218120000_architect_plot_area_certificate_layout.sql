-- Plot Area Certificate (ANNEXURE 3): architect address lines for signature block.
INSERT INTO public.application_document_placeholders
  (document_id, placeholder_id, required, sort_order, section_label)
SELECT d.id, v.placeholder_id, false, v.sort_order, v.section_label
FROM public.application_documents d
CROSS JOIN (
  VALUES
    ('architect_address_line_1', 310, 'Consultant'),
    ('architect_address_line_2', 320, 'Consultant'),
    ('architect_address_line_3', 330, 'Consultant')
) AS v(placeholder_id, sort_order, section_label)
WHERE d.slug = 'architect_plot_area_certificate'
ON CONFLICT (document_id, placeholder_id) DO UPDATE SET
  section_label = EXCLUDED.section_label,
  sort_order = EXCLUDED.sort_order;