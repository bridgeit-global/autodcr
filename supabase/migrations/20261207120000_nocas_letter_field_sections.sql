-- NOCAS / AAI: letter-field accordion section_label for left pane grouping.
-- Catalog-only; no TypeScript.

-- ---------------------------------------------------------------------------
-- Site Elevation and Site Coordinates
-- ---------------------------------------------------------------------------
INSERT INTO public.application_document_placeholders
  (document_id, placeholder_id, required, sort_order, section_label)
SELECT d.id, v.placeholder_id, false, v.sort_order, v.section_label
FROM public.application_documents d
CROSS JOIN (
  VALUES
    ('letter_date', 10, 'Date'),
    ('nocas_surveyor', 20, 'Surveyor'),
    ('nocas_surveyor_address', 30, 'Surveyor'),
    ('nocas_surveyor_email', 40, 'Surveyor'),
    ('nocas_surveyor_mobile', 50, 'Surveyor'),
    ('nocas_license_no', 60, 'Surveyor'),
    ('nocas_license_validity', 70, 'Surveyor'),
    ('nocas_license_scope', 80, 'Surveyor'),
    ('nocas_license_authority', 90, 'Surveyor'),
    ('plot_cs_cts_no', 100, 'Site'),
    ('site_address', 110, 'Site'),
    ('client_name', 120, 'Site'),
    ('nocas_corner_1', 130, 'Coordinates'),
    ('nocas_lat_1', 140, 'Coordinates'),
    ('nocas_long_1', 150, 'Coordinates'),
    ('nocas_elev_1', 160, 'Coordinates'),
    ('nocas_corner_2', 170, 'Coordinates'),
    ('nocas_lat_2', 180, 'Coordinates'),
    ('nocas_long_2', 190, 'Coordinates'),
    ('nocas_elev_2', 200, 'Coordinates'),
    ('nocas_corner_3', 210, 'Coordinates'),
    ('nocas_lat_3', 220, 'Coordinates'),
    ('nocas_long_3', 230, 'Coordinates'),
    ('nocas_elev_3', 240, 'Coordinates'),
    ('nocas_corner_4', 250, 'Coordinates'),
    ('nocas_lat_4', 260, 'Coordinates'),
    ('nocas_long_4', 270, 'Coordinates'),
    ('nocas_elev_4', 280, 'Coordinates'),
    ('nocas_highest_site_elevation', 290, 'Coordinates')
) AS v(placeholder_id, sort_order, section_label)
WHERE d.slug = 'nocas_site_elevation_coordinates'
ON CONFLICT (document_id, placeholder_id) DO UPDATE SET
  section_label = EXCLUDED.section_label,
  sort_order = EXCLUDED.sort_order,
  required = EXCLUDED.required;

-- ---------------------------------------------------------------------------
-- Undertaking 1A
-- ---------------------------------------------------------------------------
INSERT INTO public.application_document_placeholders
  (document_id, placeholder_id, required, sort_order, section_label)
SELECT d.id, v.placeholder_id, false, v.sort_order, v.section_label
FROM public.application_documents d
CROSS JOIN (
  VALUES
    ('letter_date', 10, 'Date'),
    ('nocas_a1_place', 20, 'Date'),
    ('client_name', 30, 'Applicant'),
    ('nocas_a1_address', 40, 'Applicant'),
    ('site_address', 50, 'Applicant'),
    ('nocas_a1_previous', 60, 'Previous NOC'),
    ('nocas_a1_sub', 70, 'Previous NOC'),
    ('nocas_a1_structure_height', 80, 'Previous NOC'),
    ('nocas_a1_building_height', 90, 'Previous NOC'),
    ('nocas_a1_noc2_id', 100, 'Previous NOC'),
    ('nocas_a1_noc2_letter', 110, 'Previous NOC'),
    ('nocas_a1_noc2_date', 120, 'Previous NOC'),
    ('nocas_a1_noc2_pte', 130, 'Previous NOC'),
    ('nocas_a1_noc3_id', 140, 'Previous NOC'),
    ('nocas_a1_noc3_letter', 150, 'Previous NOC'),
    ('nocas_a1_noc3_date', 160, 'Previous NOC'),
    ('nocas_a1_noc3_current', 170, 'Previous NOC'),
    ('nocas_a1_noc3_pte', 180, 'Previous NOC'),
    ('nocas_a1_noc4_id', 190, 'Previous NOC'),
    ('nocas_a1_noc4_letter', 200, 'Previous NOC'),
    ('nocas_a1_noc4_date', 210, 'Previous NOC'),
    ('nocas_a1_auth_name', 220, 'Authorisation'),
    ('nocas_a1_auth_address', 230, 'Authorisation'),
    ('nocas_a1_auth_mobile', 240, 'Authorisation'),
    ('nocas_a1_auth_email', 250, 'Authorisation'),
    ('nocas_a1_w1', 260, 'Witnesses'),
    ('nocas_a1_w2', 270, 'Witnesses')
) AS v(placeholder_id, sort_order, section_label)
WHERE d.slug = 'nocas_undertaking_1a'
ON CONFLICT (document_id, placeholder_id) DO UPDATE SET
  section_label = EXCLUDED.section_label,
  sort_order = EXCLUDED.sort_order,
  required = EXCLUDED.required;

-- ---------------------------------------------------------------------------
-- Undertaking 1B
-- ---------------------------------------------------------------------------
INSERT INTO public.application_document_placeholders
  (document_id, placeholder_id, required, sort_order, section_label)
SELECT d.id, v.placeholder_id, false, v.sort_order, v.section_label
FROM public.application_documents d
CROSS JOIN (
  VALUES
    ('letter_date', 10, 'Date'),
    ('nocas_b_place', 20, 'Date'),
    ('client_name', 30, 'Applicant'),
    ('nocas_b_address', 40, 'Applicant'),
    ('site_address', 50, 'Applicant'),
    ('nocas_pole_1', 60, 'Poles'),
    ('nocas_polecoord_1', 70, 'Poles'),
    ('nocas_airport_1', 80, 'Poles'),
    ('nocas_distance_1', 90, 'Poles'),
    ('nocas_topelev_1', 100, 'Poles'),
    ('nocas_pole_2', 110, 'Poles'),
    ('nocas_polecoord_2', 120, 'Poles'),
    ('nocas_airport_2', 130, 'Poles'),
    ('nocas_distance_2', 140, 'Poles'),
    ('nocas_topelev_2', 150, 'Poles'),
    ('nocas_pole_3', 160, 'Poles'),
    ('nocas_polecoord_3', 170, 'Poles'),
    ('nocas_airport_3', 180, 'Poles'),
    ('nocas_distance_3', 190, 'Poles'),
    ('nocas_topelev_3', 200, 'Poles'),
    ('nocas_b_w1', 210, 'Witnesses'),
    ('nocas_b_w2', 220, 'Witnesses')
) AS v(placeholder_id, sort_order, section_label)
WHERE d.slug = 'nocas_undertaking_1b'
ON CONFLICT (document_id, placeholder_id) DO UPDATE SET
  section_label = EXCLUDED.section_label,
  sort_order = EXCLUDED.sort_order,
  required = EXCLUDED.required;

-- ---------------------------------------------------------------------------
-- Undertaking 1C
-- ---------------------------------------------------------------------------
INSERT INTO public.application_document_placeholders
  (document_id, placeholder_id, required, sort_order, section_label)
SELECT d.id, v.placeholder_id, false, v.sort_order, v.section_label
FROM public.application_documents d
CROSS JOIN (
  VALUES
    ('letter_date', 10, 'Date'),
    ('nocas_c_place', 20, 'Date'),
    ('client_name', 30, 'Applicant'),
    ('nocas_c_address', 40, 'Applicant'),
    ('site_address', 50, 'Applicant'),
    ('nocas_c_pte', 60, 'NOC details'),
    ('nocas_c_letter', 70, 'NOC details'),
    ('nocas_c_letter_date', 80, 'NOC details'),
    ('nocas_c_period', 90, 'NOC details'),
    ('nocas_c_delay', 100, 'NOC details'),
    ('nocas_c_constructed_amsl', 110, 'NOC details'),
    ('nocas_c_agl', 120, 'NOC details'),
    ('nocas_c_w1', 130, 'Witnesses'),
    ('nocas_c_w2', 140, 'Witnesses')
) AS v(placeholder_id, sort_order, section_label)
WHERE d.slug = 'nocas_undertaking_1c'
ON CONFLICT (document_id, placeholder_id) DO UPDATE SET
  section_label = EXCLUDED.section_label,
  sort_order = EXCLUDED.sort_order,
  required = EXCLUDED.required;

-- ---------------------------------------------------------------------------
-- Undertaking 1D
-- ---------------------------------------------------------------------------
INSERT INTO public.application_document_placeholders
  (document_id, placeholder_id, required, sort_order, section_label)
SELECT d.id, v.placeholder_id, false, v.sort_order, v.section_label
FROM public.application_documents d
CROSS JOIN (
  VALUES
    ('letter_date', 10, 'Date'),
    ('nocas_d_place', 20, 'Date'),
    ('client_name', 30, 'Applicant'),
    ('nocas_d_address', 40, 'Applicant'),
    ('site_address', 50, 'Applicant'),
    ('nocas_d_pte', 60, 'NOC details'),
    ('nocas_d_letter', 70, 'NOC details'),
    ('nocas_d_letter_date', 80, 'NOC details'),
    ('nocas_d_status', 90, 'NOC details'),
    ('nocas_d_constructed_amsl', 100, 'NOC details'),
    ('nocas_d_agl', 110, 'NOC details'),
    ('nocas_d_w1', 120, 'Witnesses'),
    ('nocas_d_w2', 130, 'Witnesses')
) AS v(placeholder_id, sort_order, section_label)
WHERE d.slug = 'nocas_undertaking_1d'
ON CONFLICT (document_id, placeholder_id) DO UPDATE SET
  section_label = EXCLUDED.section_label,
  sort_order = EXCLUDED.sort_order,
  required = EXCLUDED.required;

-- ---------------------------------------------------------------------------
-- Undertaking 1E
-- ---------------------------------------------------------------------------
INSERT INTO public.application_document_placeholders
  (document_id, placeholder_id, required, sort_order, section_label)
SELECT d.id, v.placeholder_id, false, v.sort_order, v.section_label
FROM public.application_documents d
CROSS JOIN (
  VALUES
    ('letter_date', 10, 'Date'),
    ('client_name', 20, 'Applicant'),
    ('site_address', 30, 'Applicant'),
    ('nocas_e_status', 40, 'Construction'),
    ('nocas_e_amsl', 50, 'Construction'),
    ('nocas_e_agl', 60, 'Construction'),
    ('nocas_e_signature', 70, 'Signatory'),
    ('nocas_e_name', 80, 'Signatory'),
    ('nocas_e_designation', 90, 'Signatory'),
    ('nocas_e_w1', 100, 'Witnesses'),
    ('nocas_e_w2', 110, 'Witnesses')
) AS v(placeholder_id, sort_order, section_label)
WHERE d.slug = 'nocas_undertaking_1e'
ON CONFLICT (document_id, placeholder_id) DO UPDATE SET
  section_label = EXCLUDED.section_label,
  sort_order = EXCLUDED.sort_order,
  required = EXCLUDED.required;

-- ---------------------------------------------------------------------------
-- Undertaking 1F
-- ---------------------------------------------------------------------------
INSERT INTO public.application_document_placeholders
  (document_id, placeholder_id, required, sort_order, section_label)
SELECT d.id, v.placeholder_id, false, v.sort_order, v.section_label
FROM public.application_documents d
CROSS JOIN (
  VALUES
    ('letter_date', 10, 'Date'),
    ('nocas_f_place', 20, 'Date'),
    ('client_name', 30, 'Applicant'),
    ('nocas_f_address', 40, 'Applicant'),
    ('site_address', 50, 'Applicant'),
    ('nocas_f_ownership', 60, 'Ownership'),
    ('nocas_f_auth_name', 70, 'Authorisation'),
    ('nocas_f_auth_address', 80, 'Authorisation'),
    ('nocas_f_auth_mobile', 90, 'Authorisation'),
    ('nocas_f_auth_email', 100, 'Authorisation'),
    ('nocas_f_auth_name2', 110, 'Authorisation'),
    ('nocas_f_w1', 120, 'Witnesses'),
    ('nocas_f_w2', 130, 'Witnesses')
) AS v(placeholder_id, sort_order, section_label)
WHERE d.slug = 'nocas_undertaking_1f'
ON CONFLICT (document_id, placeholder_id) DO UPDATE SET
  section_label = EXCLUDED.section_label,
  sort_order = EXCLUDED.sort_order,
  required = EXCLUDED.required;

-- ---------------------------------------------------------------------------
-- Undertaking 1G
-- ---------------------------------------------------------------------------
INSERT INTO public.application_document_placeholders
  (document_id, placeholder_id, required, sort_order, section_label)
SELECT d.id, v.placeholder_id, false, v.sort_order, v.section_label
FROM public.application_documents d
CROSS JOIN (
  VALUES
    ('letter_date', 10, 'Date'),
    ('nocas_1g_place', 20, 'Date'),
    ('client_name', 30, 'Applicant'),
    ('site_address', 40, 'Applicant'),
    ('nocas_1g_noc_id', 50, 'Transfer'),
    ('nocas_1g_reason', 60, 'Transfer'),
    ('nocas_1g_previous_name', 70, 'Transfer'),
    ('nocas_1g_previous_email', 80, 'Transfer'),
    ('nocas_1g_new_applicant', 90, 'Transfer'),
    ('nocas_1g_new_email', 100, 'Transfer'),
    ('nocas_1g_communication', 110, 'Transfer'),
    ('nocas_1g_mobile', 120, 'Transfer'),
    ('nocas_1g_dashboard_name', 130, 'Transfer'),
    ('nocas_1g_dashboard_email', 140, 'Transfer'),
    ('nocas_1g_witness', 150, 'Witnesses')
) AS v(placeholder_id, sort_order, section_label)
WHERE d.slug = 'nocas_undertaking_1g'
ON CONFLICT (document_id, placeholder_id) DO UPDATE SET
  section_label = EXCLUDED.section_label,
  sort_order = EXCLUDED.sort_order,
  required = EXCLUDED.required;

-- Clearer field labels (left pane VALUE column)
UPDATE public.placeholders SET label = v.label, updated_at = now()
FROM (
  VALUES
    ('nocas_a1_address', 'Correspondence address'),
    ('nocas_a1_previous', 'Previous NOC option'),
    ('nocas_a1_sub', 'Vacant / existing structure option'),
    ('nocas_a1_structure_height', 'Existing structure height (m AMSL)'),
    ('nocas_a1_building_height', 'Constructed building height (m AMSL)'),
    ('nocas_a1_noc2_id', 'Expired NOC ID'),
    ('nocas_a1_noc2_letter', 'Expired NOC letter no.'),
    ('nocas_a1_noc2_date', 'Expired NOC date'),
    ('nocas_a1_noc2_pte', 'Expired NOC PTE (m AMSL)'),
    ('nocas_a1_noc3_id', 'Valid NOC ID'),
    ('nocas_a1_noc3_letter', 'Valid NOC letter no.'),
    ('nocas_a1_noc3_date', 'Valid NOC date'),
    ('nocas_a1_noc3_current', 'Current top elevation (m AMSL)'),
    ('nocas_a1_noc3_pte', 'Valid NOC PTE (m AMSL)'),
    ('nocas_a1_noc4_id', 'Adjacent-plot NOC ID'),
    ('nocas_a1_noc4_letter', 'Adjacent-plot NOC letter no.'),
    ('nocas_a1_noc4_date', 'Adjacent-plot NOC date'),
    ('nocas_a1_auth_name', 'Authorised person name'),
    ('nocas_a1_auth_address', 'Authorised person address'),
    ('nocas_a1_auth_mobile', 'Authorised person mobile'),
    ('nocas_a1_auth_email', 'Authorised person email'),
    ('nocas_a1_w1', 'Witness 1'),
    ('nocas_a1_w2', 'Witness 2'),
    ('nocas_a1_place', 'Place'),
    ('nocas_b_address', 'Correspondence address'),
    ('nocas_b_place', 'Place'),
    ('nocas_b_w1', 'Witness 1'),
    ('nocas_b_w2', 'Witness 2'),
    ('nocas_pole_1', 'Pole 1 number'),
    ('nocas_polecoord_1', 'Pole 1 coordinates'),
    ('nocas_airport_1', 'Pole 1 nearest airport'),
    ('nocas_distance_1', 'Pole 1 distance'),
    ('nocas_topelev_1', 'Pole 1 top elevation'),
    ('nocas_pole_2', 'Pole 2 number'),
    ('nocas_polecoord_2', 'Pole 2 coordinates'),
    ('nocas_airport_2', 'Pole 2 nearest airport'),
    ('nocas_distance_2', 'Pole 2 distance'),
    ('nocas_topelev_2', 'Pole 2 top elevation'),
    ('nocas_pole_3', 'Pole 3 number'),
    ('nocas_polecoord_3', 'Pole 3 coordinates'),
    ('nocas_airport_3', 'Pole 3 nearest airport'),
    ('nocas_distance_3', 'Pole 3 distance'),
    ('nocas_topelev_3', 'Pole 3 top elevation'),
    ('nocas_c_address', 'Correspondence address'),
    ('nocas_c_pte', 'Permissible top elevation (m AMSL)'),
    ('nocas_c_letter', 'AAI letter no.'),
    ('nocas_c_letter_date', 'AAI letter date'),
    ('nocas_c_period', 'Revalidation period'),
    ('nocas_c_delay', 'Delay reason'),
    ('nocas_c_constructed_amsl', 'Constructed elevation (m AMSL)'),
    ('nocas_c_agl', 'Height above ground (m)'),
    ('nocas_c_w1', 'Witness 1'),
    ('nocas_c_w2', 'Witness 2'),
    ('nocas_c_place', 'Place'),
    ('nocas_d_address', 'Correspondence address'),
    ('nocas_d_pte', 'Permissible top elevation (m AMSL)'),
    ('nocas_d_letter', 'AAI letter no.'),
    ('nocas_d_letter_date', 'AAI letter date'),
    ('nocas_d_status', 'Construction status'),
    ('nocas_d_constructed_amsl', 'Constructed elevation (m AMSL)'),
    ('nocas_d_agl', 'Height above ground (m)'),
    ('nocas_d_w1', 'Witness 1'),
    ('nocas_d_w2', 'Witness 2'),
    ('nocas_d_place', 'Place'),
    ('nocas_e_status', 'Construction status'),
    ('nocas_e_amsl', 'Constructed elevation (m AMSL)'),
    ('nocas_e_agl', 'Height above ground (m)'),
    ('nocas_e_signature', 'Signatory signature'),
    ('nocas_e_name', 'Signatory name'),
    ('nocas_e_designation', 'Signatory designation'),
    ('nocas_e_w1', 'Witness 1'),
    ('nocas_e_w2', 'Witness 2'),
    ('nocas_f_address', 'Correspondence address'),
    ('nocas_f_ownership', 'Ownership option'),
    ('nocas_f_auth_name', 'Authorised person name'),
    ('nocas_f_auth_address', 'Authorised person address'),
    ('nocas_f_auth_mobile', 'Authorised person mobile'),
    ('nocas_f_auth_email', 'Authorised person email'),
    ('nocas_f_auth_name2', 'Authorised person name (clause)'),
    ('nocas_f_w1', 'Witness 1'),
    ('nocas_f_w2', 'Witness 2'),
    ('nocas_f_place', 'Place'),
    ('nocas_1g_noc_id', 'NOC ID'),
    ('nocas_1g_reason', 'Reason for transfer'),
    ('nocas_1g_previous_name', 'Earlier authorised firm'),
    ('nocas_1g_previous_email', 'Earlier NOCAS email'),
    ('nocas_1g_new_applicant', 'New applicant'),
    ('nocas_1g_new_email', 'New NOCAS email'),
    ('nocas_1g_communication', 'Communication address'),
    ('nocas_1g_mobile', 'Mobile no.'),
    ('nocas_1g_dashboard_name', 'Dashboard name'),
    ('nocas_1g_dashboard_email', 'Dashboard NOCAS email'),
    ('nocas_1g_witness', 'Witness'),
    ('nocas_1g_place', 'Place'),
    ('nocas_corner_1', 'Corner 1'),
    ('nocas_lat_1', 'Latitude 1'),
    ('nocas_long_1', 'Longitude 1'),
    ('nocas_elev_1', 'Elevation 1 (m AMSL)'),
    ('nocas_corner_2', 'Corner 2'),
    ('nocas_lat_2', 'Latitude 2'),
    ('nocas_long_2', 'Longitude 2'),
    ('nocas_elev_2', 'Elevation 2 (m AMSL)'),
    ('nocas_corner_3', 'Corner 3'),
    ('nocas_lat_3', 'Latitude 3'),
    ('nocas_long_3', 'Longitude 3'),
    ('nocas_elev_3', 'Elevation 3 (m AMSL)'),
    ('nocas_corner_4', 'Corner 4'),
    ('nocas_lat_4', 'Latitude 4'),
    ('nocas_long_4', 'Longitude 4'),
    ('nocas_elev_4', 'Elevation 4 (m AMSL)'),
    ('nocas_highest_site_elevation', 'Highest site elevation'),
    ('nocas_surveyor', 'Licensed surveyor name'),
    ('nocas_surveyor_address', 'Surveyor address'),
    ('nocas_surveyor_email', 'Surveyor email'),
    ('nocas_surveyor_mobile', 'Surveyor mobile'),
    ('nocas_license_no', 'License number'),
    ('nocas_license_validity', 'License validity'),
    ('nocas_license_scope', 'Scope of license'),
    ('nocas_license_authority', 'License issuing authority')
) AS v(id, label)
WHERE placeholders.id = v.id;
