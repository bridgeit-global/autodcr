-- MahaRERA Registration: letter-field accordion section_label + sort_order.
-- Catalog-only; mirrors NOCAS pattern in 20261207120000_nocas_letter_field_sections.sql.

-- ---------------------------------------------------------------------------
-- 1. Disclosure — secured / unsecured finance
-- ---------------------------------------------------------------------------
INSERT INTO public.application_document_placeholders
  (document_id, placeholder_id, required, sort_order, section_label)
SELECT d.id, v.placeholder_id, false, v.sort_order, v.section_label
FROM public.application_documents d
CROSS JOIN (
  VALUES
    ('date', 10, 'Date'),
    ('place', 20, 'Date'),
    ('project_title', 30, 'Project'),
    ('ms_name', 40, 'Project'),
    ('lender_name', 50, 'Finance'),
    ('lender_address_branch', 60, 'Finance'),
    ('borrowing_disbursement_date', 70, 'Finance'),
    ('sanctioned_amount', 80, 'Finance'),
    ('disbursed_amount', 90, 'Finance'),
    ('outstanding_amount', 100, 'Finance'),
    ('mortgage_details', 110, 'Finance'),
    ('owner_ca_name', 120, 'Signatory'),
    ('signatory_designation', 130, 'Signatory'),
    ('declarant_capacity', 140, 'Signatory')
) AS v(placeholder_id, sort_order, section_label)
WHERE d.slug = 'maharera_disclosure_secured_unsecured_finance'
ON CONFLICT (document_id, placeholder_id) DO UPDATE SET
  section_label = EXCLUDED.section_label,
  sort_order = EXCLUDED.sort_order;

-- ---------------------------------------------------------------------------
-- 2. Disclosure — interest in other RE organizations
-- ---------------------------------------------------------------------------
INSERT INTO public.application_document_placeholders
  (document_id, placeholder_id, required, sort_order, section_label)
SELECT d.id, v.placeholder_id, false, v.sort_order, v.section_label
FROM public.application_documents d
CROSS JOIN (
  VALUES
    ('date', 10, 'Date'),
    ('place', 20, 'Date'),
    ('ms_name', 30, 'Project'),
    ('owner_ca_name', 40, 'Signatory'),
    ('partner_1_name', 50, 'Partner 1'),
    ('partner_1_din_dpin', 60, 'Partner 1'),
    ('partner_1_role_answer', 70, 'Partner 1'),
    ('partner_1_signatory_designation', 80, 'Partner 1'),
    ('partner_1_org1_name', 90, 'Partner 1 orgs'),
    ('partner_1_org1_address', 100, 'Partner 1 orgs'),
    ('partner_1_org1_rera_no', 110, 'Partner 1 orgs'),
    ('partner_1_org2_name', 120, 'Partner 1 orgs'),
    ('partner_1_org2_address', 130, 'Partner 1 orgs'),
    ('partner_1_org2_rera_no', 140, 'Partner 1 orgs'),
    ('partner_1_org3_name', 150, 'Partner 1 orgs'),
    ('partner_1_org3_address', 160, 'Partner 1 orgs'),
    ('partner_1_org3_rera_no', 170, 'Partner 1 orgs'),
    ('partner_1_org4_name', 180, 'Partner 1 orgs'),
    ('partner_1_org4_address', 190, 'Partner 1 orgs'),
    ('partner_1_org4_rera_no', 200, 'Partner 1 orgs'),
    ('partner_1_status1_rera_no', 210, 'Partner 1 status'),
    ('partner_1_status1_completion', 220, 'Partner 1 status'),
    ('partner_1_status1_complaint', 230, 'Partner 1 status'),
    ('partner_1_status1_warrant', 240, 'Partner 1 status'),
    ('partner_1_status1_revoked', 250, 'Partner 1 status'),
    ('partner_1_status2_rera_no', 260, 'Partner 1 status'),
    ('partner_1_status2_completion', 270, 'Partner 1 status'),
    ('partner_1_status2_complaint', 280, 'Partner 1 status'),
    ('partner_1_status2_warrant', 290, 'Partner 1 status'),
    ('partner_1_status2_revoked', 300, 'Partner 1 status'),
    ('partner_1_status3_rera_no', 310, 'Partner 1 status'),
    ('partner_1_status3_completion', 320, 'Partner 1 status'),
    ('partner_1_status3_complaint', 330, 'Partner 1 status'),
    ('partner_1_status3_warrant', 340, 'Partner 1 status'),
    ('partner_1_status3_revoked', 350, 'Partner 1 status'),
    ('partner_1_status4_rera_no', 360, 'Partner 1 status'),
    ('partner_1_status4_completion', 370, 'Partner 1 status'),
    ('partner_1_status4_complaint', 380, 'Partner 1 status'),
    ('partner_1_status4_warrant', 390, 'Partner 1 status'),
    ('partner_1_status4_revoked', 400, 'Partner 1 status'),
    ('partner_2_name', 410, 'Partner 2'),
    ('partner_2_din_dpin', 420, 'Partner 2'),
    ('partner_2_role_answer', 430, 'Partner 2'),
    ('partner_2_signatory_designation', 440, 'Partner 2'),
    ('partner_2_org1_name', 450, 'Partner 2 orgs'),
    ('partner_2_org1_address', 460, 'Partner 2 orgs'),
    ('partner_2_org1_rera_no', 470, 'Partner 2 orgs'),
    ('partner_2_org2_name', 480, 'Partner 2 orgs'),
    ('partner_2_org2_address', 490, 'Partner 2 orgs'),
    ('partner_2_org2_rera_no', 500, 'Partner 2 orgs'),
    ('partner_2_org3_name', 510, 'Partner 2 orgs'),
    ('partner_2_org3_address', 520, 'Partner 2 orgs'),
    ('partner_2_org3_rera_no', 530, 'Partner 2 orgs'),
    ('partner_2_org4_name', 540, 'Partner 2 orgs'),
    ('partner_2_org4_address', 550, 'Partner 2 orgs'),
    ('partner_2_org4_rera_no', 560, 'Partner 2 orgs'),
    ('partner_2_status1_rera_no', 570, 'Partner 2 status'),
    ('partner_2_status1_completion', 580, 'Partner 2 status'),
    ('partner_2_status1_complaint', 590, 'Partner 2 status'),
    ('partner_2_status1_warrant', 600, 'Partner 2 status'),
    ('partner_2_status1_revoked', 610, 'Partner 2 status'),
    ('partner_2_status2_rera_no', 620, 'Partner 2 status'),
    ('partner_2_status2_completion', 630, 'Partner 2 status'),
    ('partner_2_status2_complaint', 640, 'Partner 2 status'),
    ('partner_2_status2_warrant', 650, 'Partner 2 status'),
    ('partner_2_status2_revoked', 660, 'Partner 2 status'),
    ('partner_2_status3_rera_no', 670, 'Partner 2 status'),
    ('partner_2_status3_completion', 680, 'Partner 2 status'),
    ('partner_2_status3_complaint', 690, 'Partner 2 status'),
    ('partner_2_status3_warrant', 700, 'Partner 2 status'),
    ('partner_2_status3_revoked', 710, 'Partner 2 status'),
    ('partner_2_status4_rera_no', 720, 'Partner 2 status'),
    ('partner_2_status4_completion', 730, 'Partner 2 status'),
    ('partner_2_status4_complaint', 740, 'Partner 2 status'),
    ('partner_2_status4_warrant', 750, 'Partner 2 status'),
    ('partner_2_status4_revoked', 760, 'Partner 2 status')
) AS v(placeholder_id, sort_order, section_label)
WHERE d.slug = 'maharera_disclosure_interest_other_reo'
ON CONFLICT (document_id, placeholder_id) DO UPDATE SET
  section_label = EXCLUDED.section_label,
  sort_order = EXCLUDED.sort_order;

-- ---------------------------------------------------------------------------
-- 3. Annexure A — declaration cum undertaking
-- ---------------------------------------------------------------------------
INSERT INTO public.application_document_placeholders
  (document_id, placeholder_id, required, sort_order, section_label)
SELECT d.id, v.placeholder_id, false, v.sort_order, v.section_label
FROM public.application_documents d
CROSS JOIN (
  VALUES
    ('date', 10, 'Date'),
    ('place', 20, 'Date'),
    ('project_title', 30, 'Project'),
    ('ms_name', 40, 'Project'),
    ('land_description', 50, 'Project'),
    ('project_land_area', 60, 'Project'),
    ('promoter_office_address', 70, 'Project'),
    ('owner_ca_name', 80, 'Signatory'),
    ('signatory_designation', 90, 'Signatory'),
    ('declarant_capacity', 100, 'Signatory'),
    ('declarant_capacity_2', 110, 'Signatory')
) AS v(placeholder_id, sort_order, section_label)
WHERE d.slug = 'maharera_annexure_a_declaration_undertaking'
ON CONFLICT (document_id, placeholder_id) DO UPDATE SET
  section_label = EXCLUDED.section_label,
  sort_order = EXCLUDED.sort_order;

-- ---------------------------------------------------------------------------
-- 4. Format A — designated bank accounts
-- ---------------------------------------------------------------------------
INSERT INTO public.application_document_placeholders
  (document_id, placeholder_id, required, sort_order, section_label)
SELECT d.id, v.placeholder_id, false, v.sort_order, v.section_label
FROM public.application_documents d
CROSS JOIN (
  VALUES
    ('date', 10, 'Date'),
    ('place', 20, 'Date'),
    ('project_title', 30, 'Project'),
    ('ms_name', 40, 'Project'),
    ('bank_name', 50, 'Accounts'),
    ('bank_branch_name_address', 60, 'Accounts'),
    ('bank_ifsc', 70, 'Accounts'),
    ('branch_manager_email', 80, 'Accounts'),
    ('designated_promoter_name', 90, 'Accounts'),
    ('collection_account_no', 100, 'Accounts'),
    ('separate_account_no', 110, 'Accounts'),
    ('transaction_account_no', 120, 'Accounts'),
    ('owner_ca_name', 130, 'Signatory'),
    ('signatory_designation', 140, 'Signatory')
) AS v(placeholder_id, sort_order, section_label)
WHERE d.slug = 'maharera_format_a_designated_bank_accounts'
ON CONFLICT (document_id, placeholder_id) DO UPDATE SET
  section_label = EXCLUDED.section_label,
  sort_order = EXCLUDED.sort_order;

-- ---------------------------------------------------------------------------
-- 5. Format D — commencement certificate declaration
-- ---------------------------------------------------------------------------
INSERT INTO public.application_document_placeholders
  (document_id, placeholder_id, required, sort_order, section_label)
SELECT d.id, v.placeholder_id, false, v.sort_order, v.section_label
FROM public.application_documents d
CROSS JOIN (
  VALUES
    ('date', 10, 'Date'),
    ('place', 20, 'Date'),
    ('ms_name', 30, 'Project'),
    ('project_title', 35, 'Project'),
    ('plot_cs_cts_no', 45, 'Project'),
    ('planning_authority', 50, 'CC'),
    ('building_approval_date', 60, 'CC'),
    ('building_approved_configuration', 70, 'CC'),
    ('cc_approval_date', 80, 'CC'),
    ('cc_granted_habitable_floors', 90, 'CC'),
    ('total_approved_habitable_floors', 100, 'CC'),
    ('owner_ca_name', 110, 'Signatory'),
    ('signatory_designation', 120, 'Signatory')
) AS v(placeholder_id, sort_order, section_label)
WHERE d.slug = 'maharera_format_d_declaration_cc'
ON CONFLICT (document_id, placeholder_id) DO UPDATE SET
  section_label = EXCLUDED.section_label,
  sort_order = EXCLUDED.sort_order;

-- ---------------------------------------------------------------------------
-- 6. Form B — both promoters
-- ---------------------------------------------------------------------------
INSERT INTO public.application_document_placeholders
  (document_id, placeholder_id, required, sort_order, section_label)
SELECT d.id, v.placeholder_id, false, v.sort_order, v.section_label
FROM public.application_documents d
CROSS JOIN (
  VALUES
    ('place', 10, 'Date'),
    ('ms_name', 20, 'Project'),
    ('owner_ca_name', 30, 'Promoter'),
    ('promoter_authorization_date', 40, 'Promoter'),
    ('promoter_declarant_designation', 50, 'Promoter'),
    ('promoter_declarant_designation_2', 60, 'Promoter'),
    ('promoter_landowner_entity', 70, 'Promoter'),
    ('promoter_encumbrance_details', 80, 'Promoter'),
    ('promoter_project_completion_date', 90, 'Promoter'),
    ('promoter_deponent_entity', 100, 'Promoter'),
    ('promoter_deponent_designation', 110, 'Promoter'),
    ('promoter_deponent_entity_2', 120, 'Promoter'),
    ('promoter_deponent_designation_2', 130, 'Promoter'),
    ('promoter_verification_day', 140, 'Promoter'),
    ('promoter_verification_month', 150, 'Promoter'),
    ('promoter_verification_year', 160, 'Promoter'),
    ('society_declarant_name', 170, 'Society'),
    ('society_authorization_date', 180, 'Society'),
    ('society_declarant_designation', 190, 'Society'),
    ('society_declarant_name_2', 200, 'Society'),
    ('society_declarant_designation_2', 210, 'Society'),
    ('society_landowner_entity', 220, 'Society'),
    ('society_encumbrance_details', 230, 'Society'),
    ('society_project_completion_date', 240, 'Society'),
    ('society_deponent_entity', 250, 'Society'),
    ('society_deponent_designation', 260, 'Society'),
    ('society_deponent_entity_2', 270, 'Society'),
    ('society_deponent_designation_2', 280, 'Society'),
    ('society_verification_day', 290, 'Society'),
    ('society_verification_month', 300, 'Society'),
    ('society_verification_year', 310, 'Society')
) AS v(placeholder_id, sort_order, section_label)
WHERE d.slug = 'maharera_form_b_both_promoters'
ON CONFLICT (document_id, placeholder_id) DO UPDATE SET
  section_label = EXCLUDED.section_label,
  sort_order = EXCLUDED.sort_order;

-- ---------------------------------------------------------------------------
-- 7. Form B — promoter only
-- ---------------------------------------------------------------------------
INSERT INTO public.application_document_placeholders
  (document_id, placeholder_id, required, sort_order, section_label)
SELECT d.id, v.placeholder_id, false, v.sort_order, v.section_label
FROM public.application_documents d
CROSS JOIN (
  VALUES
    ('place', 10, 'Date'),
    ('ms_name', 20, 'Project'),
    ('owner_ca_name', 30, 'Promoter'),
    ('promoter_authorization_date', 40, 'Promoter'),
    ('promoter_declarant_designation', 50, 'Promoter'),
    ('promoter_declarant_designation_2', 60, 'Promoter'),
    ('promoter_landowner_entity', 70, 'Promoter'),
    ('promoter_encumbrance_details', 80, 'Promoter'),
    ('promoter_project_completion_date', 90, 'Promoter'),
    ('promoter_deponent_entity', 100, 'Promoter'),
    ('promoter_deponent_designation', 110, 'Promoter'),
    ('promoter_deponent_entity_2', 120, 'Promoter'),
    ('promoter_deponent_designation_2', 130, 'Promoter'),
    ('promoter_verification_day', 140, 'Promoter'),
    ('promoter_verification_month', 150, 'Promoter'),
    ('promoter_verification_year', 160, 'Promoter')
) AS v(placeholder_id, sort_order, section_label)
WHERE d.slug = 'maharera_form_b_promoter_only'
ON CONFLICT (document_id, placeholder_id) DO UPDATE SET
  section_label = EXCLUDED.section_label,
  sort_order = EXCLUDED.sort_order;

-- ---------------------------------------------------------------------------
-- 8. Form B — society / landowner only
-- ---------------------------------------------------------------------------
INSERT INTO public.application_document_placeholders
  (document_id, placeholder_id, required, sort_order, section_label)
SELECT d.id, v.placeholder_id, false, v.sort_order, v.section_label
FROM public.application_documents d
CROSS JOIN (
  VALUES
    ('place', 10, 'Date'),
    ('ms_name', 20, 'Project'),
    ('society_declarant_name', 30, 'Society'),
    ('society_authorization_date', 40, 'Society'),
    ('society_declarant_designation', 50, 'Society'),
    ('society_declarant_name_2', 60, 'Society'),
    ('society_declarant_designation_2', 70, 'Society'),
    ('society_landowner_entity', 80, 'Society'),
    ('society_encumbrance_details', 90, 'Society'),
    ('society_project_completion_date', 100, 'Society'),
    ('society_deponent_entity', 110, 'Society'),
    ('society_deponent_designation', 120, 'Society'),
    ('society_deponent_entity_2', 130, 'Society'),
    ('society_deponent_designation_2', 140, 'Society'),
    ('society_verification_day', 150, 'Society'),
    ('society_verification_month', 160, 'Society'),
    ('society_verification_year', 170, 'Society')
) AS v(placeholder_id, sort_order, section_label)
WHERE d.slug = 'maharera_form_b_society_landowner'
ON CONFLICT (document_id, placeholder_id) DO UPDATE SET
  section_label = EXCLUDED.section_label,
  sort_order = EXCLUDED.sort_order;
