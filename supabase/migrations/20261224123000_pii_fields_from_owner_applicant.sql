-- Personal Identification Information identity extras come from the owner applicant row.

UPDATE public.placeholders
SET source_table = 'owner_applicant',
    source_column = 'aadhaar_no',
    updated_at = now()
WHERE id = 'aadhar';

UPDATE public.placeholders
SET source_table = 'owner_applicant',
    source_column = 'date_of_birth',
    updated_at = now()
WHERE id = 'date_of_birth';

UPDATE public.placeholders
SET source_table = 'owner_applicant',
    source_column = 'occupation',
    updated_at = now()
WHERE id = 'occupation';

UPDATE public.placeholders
SET source_table = 'owner_applicant',
    source_column = 'residential_address',
    updated_at = now()
WHERE id = 'residential_address';
