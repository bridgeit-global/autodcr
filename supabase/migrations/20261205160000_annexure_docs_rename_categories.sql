-- Rename Annexure Docs tab labels to Annexure - I / II / III.

UPDATE public.application_documents
SET category = v.category,
    updated_at = now()
FROM (
  VALUES
    ('annexure_i', 'Annexure - I'),
    ('annexure_ii', 'Annexure - II'),
    ('annexure_iii', 'Annexure - III')
) AS v(slug, category)
WHERE application_documents.slug = v.slug;
