-- Annexure III applicant age is completed years from the owner date of birth.
UPDATE public.placeholders
SET source_table = 'owner_applicant',
    source_column = 'date_of_birth',
    label = 'Applicant age (years)',
    updated_at = now()
WHERE id = 'applicant_age';
