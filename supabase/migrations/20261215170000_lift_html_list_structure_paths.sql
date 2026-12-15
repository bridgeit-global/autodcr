-- Lift HTML paths: list-structure folders per application (like Fire/provisional-fire-noc/).
UPDATE public.application_documents SET html = v.html
FROM (VALUES
  ('lift_form_a', 'Maharashtra_Lift/permission-to-erect/form_a.html'),
  ('lift_form_a1', 'Maharashtra_Lift/permission-to-erect/form_a1.html'),
  ('lift_form_a2', 'Maharashtra_Lift/permission-to-erect/form_a2.html'),
  ('lift_form_a3', 'Maharashtra_Lift/permission-to-erect/form_a3.html'),
  ('lift_architect_certificate', 'Maharashtra_Lift/permission-to-erect/architect_certificate.html'),
  ('lift_structural_stability_certificate', 'Maharashtra_Lift/permission-to-erect/structural_stability_certificate.html'),
  ('lift_annexure_1', 'Maharashtra_Lift/permission-to-erect/annexure_1_document_list.html'),
  ('lift_annexure_c', 'Maharashtra_Lift/permission-to-erect/annexure_c_reference.html'),
  ('lift_form_b', 'Maharashtra_Lift/licence-to-work/form_b.html'),
  ('lift_form_b1', 'Maharashtra_Lift/licence-to-work/form_b1.html'),
  ('lift_form_b2', 'Maharashtra_Lift/licence-to-work/form_b2.html'),
  ('lift_form_b3', 'Maharashtra_Lift/licence-to-work/form_b3.html'),
  ('lift_form_b4', 'Maharashtra_Lift/licence-to-work/form_b4.html'),
  ('lift_annexure_c_licence', 'Maharashtra_Lift/licence-to-work/annexure_c_reference.html')
) AS v(slug, html)
WHERE application_documents.slug = v.slug;
