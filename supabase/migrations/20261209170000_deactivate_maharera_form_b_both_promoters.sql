-- Remove Form B – Affidavit cum Declaration (Both Promoters) from Registration tabs.
-- Promoter-only and Society/Landowner Form B variants remain active.

UPDATE public.application_documents
SET is_active = false
WHERE slug = 'maharera_form_b_both_promoters';
