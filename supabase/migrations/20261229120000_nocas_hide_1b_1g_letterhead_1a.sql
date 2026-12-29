-- AAI NOC: hide Undertaking 1B–1G; print Undertaking 1A on owner letterhead.

UPDATE public.application_documents
SET is_active = false
WHERE slug IN (
  'nocas_undertaking_1b',
  'nocas_undertaking_1c',
  'nocas_undertaking_1d',
  'nocas_undertaking_1e',
  'nocas_undertaking_1f',
  'nocas_undertaking_1g'
);

UPDATE public.application_documents
SET show_letterhead = true,
    letterhead_source = 'owner'
WHERE slug = 'nocas_undertaking_1a';
