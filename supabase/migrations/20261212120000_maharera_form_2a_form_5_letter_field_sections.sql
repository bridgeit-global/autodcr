-- MahaRERA Annual Form 2A / Form 5: letter-field accordion section_label + sort_order.
-- Catalog-only; table UI is HTML-driven via <thead> token grids in Form 2A.

-- ---------------------------------------------------------------------------
-- Form 2A – Quality Assurance
-- ---------------------------------------------------------------------------
INSERT INTO public.application_document_placeholders
  (document_id, placeholder_id, required, sort_order, section_label)
SELECT d.id, v.placeholder_id, false, v.sort_order, v.section_label
FROM public.application_documents d
CROSS JOIN (
  VALUES
    ('date', 10, 'Date'),
    ('project_title', 20, 'Project'),
    ('ms_name', 30, 'Project'),
    ('maharera_no', 40, 'Project'),
    ('f2a_promoter_name_address', 50, 'Project'),
    ('f2a_engineer_site_supervisor_name', 60, 'Project'),
    ('f2a_certificate_no', 70, 'Certificate'),
    ('f2a_year_ending', 80, 'Certificate'),
    ('f2a_struct_01_yes', 90, '1. Structural Design, Stability and Testing'),
    ('f2a_struct_01_no', 100, '1. Structural Design, Stability and Testing'),
    ('f2a_struct_01_remarks', 110, '1. Structural Design, Stability and Testing'),
    ('f2a_struct_02_yes', 120, '1. Structural Design, Stability and Testing'),
    ('f2a_struct_02_no', 130, '1. Structural Design, Stability and Testing'),
    ('f2a_struct_engineer_name', 140, '1. Structural Design, Stability and Testing'),
    ('f2a_struct_engineer_license', 150, '1. Structural Design, Stability and Testing'),
    ('f2a_struct_engineer_mobile', 160, '1. Structural Design, Stability and Testing'),
    ('f2a_struct_engineer_email', 170, '1. Structural Design, Stability and Testing'),
    ('f2a_struct_03_yes', 180, '1. Structural Design, Stability and Testing'),
    ('f2a_struct_03_no', 190, '1. Structural Design, Stability and Testing'),
    ('f2a_struct_03_remarks', 200, '1. Structural Design, Stability and Testing'),
    ('f2a_struct_04_yes', 210, '1. Structural Design, Stability and Testing'),
    ('f2a_struct_04_no', 220, '1. Structural Design, Stability and Testing'),
    ('f2a_struct_04_remarks', 230, '1. Structural Design, Stability and Testing'),
    ('f2a_struct_05_yes', 240, '1. Structural Design, Stability and Testing'),
    ('f2a_struct_05_no', 250, '1. Structural Design, Stability and Testing'),
    ('f2a_struct_05_remarks', 260, '1. Structural Design, Stability and Testing'),
    ('f2a_struct_06_yes', 270, '1. Structural Design, Stability and Testing'),
    ('f2a_struct_06_no', 280, '1. Structural Design, Stability and Testing'),
    ('f2a_struct_06_remarks', 290, '1. Structural Design, Stability and Testing'),
    ('f2a_input_01_yes', 300, '2. Input Materials'),
    ('f2a_input_01_no', 310, '2. Input Materials'),
    ('f2a_input_01_remarks', 320, '2. Input Materials'),
    ('f2a_input_02_yes', 330, '2. Input Materials'),
    ('f2a_input_02_no', 340, '2. Input Materials'),
    ('f2a_input_02_remarks', 350, '2. Input Materials'),
    ('f2a_input_03_yes', 360, '2. Input Materials'),
    ('f2a_input_03_no', 370, '2. Input Materials'),
    ('f2a_input_03_remarks', 380, '2. Input Materials'),
    ('f2a_input_04_yes', 390, '2. Input Materials'),
    ('f2a_input_04_no', 400, '2. Input Materials'),
    ('f2a_input_04_remarks', 410, '2. Input Materials'),
    ('f2a_work_01_yes', 420, '3. Quality of Workmanship'),
    ('f2a_work_01_no', 430, '3. Quality of Workmanship'),
    ('f2a_work_01_remarks', 440, '3. Quality of Workmanship'),
    ('f2a_work_02_yes', 450, '3. Quality of Workmanship'),
    ('f2a_work_02_no', 460, '3. Quality of Workmanship'),
    ('f2a_work_02_remarks', 470, '3. Quality of Workmanship'),
    ('f2a_work_03_yes', 480, '3. Quality of Workmanship'),
    ('f2a_work_03_no', 490, '3. Quality of Workmanship'),
    ('f2a_work_03_remarks', 500, '3. Quality of Workmanship'),
    ('f2a_work_04_yes', 510, '3. Quality of Workmanship'),
    ('f2a_work_04_no', 520, '3. Quality of Workmanship'),
    ('f2a_work_04_remarks', 530, '3. Quality of Workmanship'),
    ('f2a_work_05_yes', 540, '3. Quality of Workmanship'),
    ('f2a_work_05_no', 550, '3. Quality of Workmanship'),
    ('f2a_work_05_remarks', 560, '3. Quality of Workmanship'),
    ('f2a_misc_01_yes', 570, '4. Miscellaneous'),
    ('f2a_misc_01_no', 580, '4. Miscellaneous'),
    ('f2a_misc_01_remarks', 590, '4. Miscellaneous'),
    ('f2a_misc_02_yes', 600, '4. Miscellaneous'),
    ('f2a_misc_02_no', 610, '4. Miscellaneous'),
    ('f2a_misc_02_remarks', 620, '4. Miscellaneous'),
    ('f2a_misc_03_yes', 630, '4. Miscellaneous'),
    ('f2a_misc_03_no', 640, '4. Miscellaneous'),
    ('f2a_misc_03_remarks', 650, '4. Miscellaneous'),
    ('f2a_misc_04_yes', 660, '4. Miscellaneous'),
    ('f2a_misc_04_no', 670, '4. Miscellaneous'),
    ('f2a_misc_04_remarks', 680, '4. Miscellaneous'),
    ('f2a_misc_05_yes', 690, '4. Miscellaneous'),
    ('f2a_misc_05_no', 700, '4. Miscellaneous'),
    ('f2a_misc_05_remarks', 710, '4. Miscellaneous'),
    ('f2a_misc_06_yes', 720, '4. Miscellaneous'),
    ('f2a_misc_06_no', 730, '4. Miscellaneous'),
    ('f2a_misc_06_remarks', 740, '4. Miscellaneous'),
    ('f2a_misc_07_yes', 750, '4. Miscellaneous'),
    ('f2a_misc_07_no', 760, '4. Miscellaneous'),
    ('f2a_misc_07_remarks', 770, '4. Miscellaneous'),
    ('f2a_misc_08_yes', 780, '4. Miscellaneous'),
    ('f2a_misc_08_no', 790, '4. Miscellaneous'),
    ('f2a_misc_08_remarks', 800, '4. Miscellaneous'),
    ('f2a_engineer_name', 810, 'Signatory'),
    ('f2a_qualification', 820, 'Signatory'),
    ('f2a_license_no', 830, 'Signatory'),
    ('f2a_phone_no', 840, 'Signatory'),
    ('place', 850, 'Signatory'),
    ('f2a_promoter_signature', 860, 'Signatory'),
    ('owner_ca_name', 870, 'Signatory')
) AS v(placeholder_id, sort_order, section_label)
WHERE d.slug = 'maharera_form_2a_quality_assurance'
ON CONFLICT (document_id, placeholder_id) DO UPDATE SET
  section_label = EXCLUDED.section_label,
  sort_order = EXCLUDED.sort_order;

-- ---------------------------------------------------------------------------
-- Form 5 – Annual Report on Statement of Accounts
-- ---------------------------------------------------------------------------
INSERT INTO public.application_document_placeholders
  (document_id, placeholder_id, required, sort_order, section_label)
SELECT d.id, v.placeholder_id, false, v.sort_order, v.section_label
FROM public.application_documents d
CROSS JOIN (
  VALUES
    ('date', 10, 'Date'),
    ('f5_promoter_name_address', 20, 'Addressee'),
    ('project_title', 30, 'Project'),
    ('ms_name', 40, 'Project'),
    ('maharera_no', 50, 'Project'),
    ('f5_project_location', 60, 'Project'),
    ('f5_project_completion_percent', 70, 'Project'),
    ('f5_project_reference', 80, 'Project'),
    ('f5_period_from', 90, 'Period'),
    ('f5_period_to', 100, 'Period'),
    ('f5_period_ended', 110, 'Period'),
    ('f5_amount_collected_during_year', 120, 'Amounts'),
    ('f5_amount_collected_till_date', 130, 'Amounts'),
    ('f5_amount_withdrawn_during_year', 140, 'Amounts'),
    ('f5_amount_withdrawn_till_date', 150, 'Amounts'),
    ('f5_exception_details', 160, 'Exceptions'),
    ('f5_ca_signatory_name', 170, 'Signatory'),
    ('place', 180, 'Signatory'),
    ('f5_ca_full_address', 190, 'Signatory'),
    ('f5_membership_no', 200, 'Signatory'),
    ('f5_contact_no', 210, 'Signatory'),
    ('f5_email', 220, 'Signatory')
) AS v(placeholder_id, sort_order, section_label)
WHERE d.slug = 'maharera_form_5_annual_report_accounts'
ON CONFLICT (document_id, placeholder_id) DO UPDATE SET
  section_label = EXCLUDED.section_label,
  sort_order = EXCLUDED.sort_order;
