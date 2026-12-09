-- MahaRERA Registration: owner letterhead on 4 disclosure/format docs;
-- keep Annexure A + Form B variants letterhead-off (stamp space in HTML).

UPDATE public.application_documents
SET
  show_letterhead = true,
  letterhead_source = 'owner'
WHERE slug IN (
  'maharera_disclosure_secured_unsecured_finance',
  'maharera_disclosure_interest_other_reo',
  'maharera_format_a_designated_bank_accounts',
  'maharera_format_d_declaration_cc'
);

UPDATE public.application_documents
SET
  show_letterhead = false,
  letterhead_source = 'owner'
WHERE slug IN (
  'maharera_annexure_a_declaration_undertaking',
  'maharera_form_b_both_promoters',
  'maharera_form_b_promoter_only',
  'maharera_form_b_society_landowner'
);
