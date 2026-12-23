-- Personal Identification Information uses the owner's letterhead.

UPDATE public.application_documents
SET show_letterhead = true,
    letterhead_source = 'owner'
WHERE slug = 'owner_personal_identification_information';
