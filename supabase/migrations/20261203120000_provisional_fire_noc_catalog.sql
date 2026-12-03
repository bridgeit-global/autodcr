-- Provisional Fire NOC: fee calculation letter + building details form (CFO).
-- Catalog only for document rows / placeholders. FIRE_* office tokens filled in preview pipeline.

UPDATE public.application_types
SET description = 'Provisional Fire Fighting NOC — fee calculation letter and building details form for CFO',
    updated_at = now()
WHERE slug = 'provisional_fire_noc';

INSERT INTO public.application_documents
  (slug, application_type_id, category, html, sign, letter_variant,
   show_letterhead, show_qrcode, letterhead_source, sort_order, is_active)
SELECT
  v.slug, t.id, v.category, v.html, v.sign, NULL, v.show_letterhead, false,
  v.letterhead_source, v.sort_order, true
FROM public.application_types t
CROSS JOIN (
  VALUES
    (
      'provisional_fire_noc_fee_calculation',
      'Fee Calculation Letter',
      'Fire/provisional-fire-noc/fee-calculation-letter.html',
      ARRAY['architect_or_ls']::text[],
      true,
      'architect_or_ls',
      10
    ),
    (
      'provisional_fire_noc_building_details',
      'Building Details Form (CFO)',
      'Fire/provisional-fire-noc/building-details-form-cfo.html',
      ARRAY['architect_or_ls']::text[],
      false,
      'architect_or_ls',
      20
    )
) AS v(slug, category, html, sign, show_letterhead, letterhead_source, sort_order)
WHERE t.slug = 'provisional_fire_noc'
ON CONFLICT (slug) DO UPDATE SET
  application_type_id = EXCLUDED.application_type_id,
  category = EXCLUDED.category,
  html = EXCLUDED.html,
  sign = EXCLUDED.sign,
  letter_variant = EXCLUDED.letter_variant,
  show_letterhead = EXCLUDED.show_letterhead,
  show_qrcode = EXCLUDED.show_qrcode,
  letterhead_source = EXCLUDED.letterhead_source,
  sort_order = EXCLUDED.sort_order,
  is_active = true,
  updated_at = now();

-- New placeholders only (do not re-insert letter_date / proposal_number / plot tokens / architect masters).
INSERT INTO public.placeholders
  (id, token, legacy_token, label, source_table, source_column, ui_group)
VALUES
  -- Fire Brigade To-block (ward → RCC via resolveFireBrigadeOffice)
  ('fire_officer_name', '{{FIRE_OFFICER_NAME}}', NULL, 'Fire officer', 'computed', NULL, 'office'),
  ('fire_organisation', '{{FIRE_ORGANISATION}}', NULL, 'Fire organisation', 'computed', NULL, 'office'),
  ('fire_address_line_1', '{{FIRE_ADDRESS_LINE_1}}', NULL, 'Fire address line 1', 'computed', NULL, 'office'),
  ('fire_address_line_2', '{{FIRE_ADDRESS_LINE_2}}', NULL, 'Fire address line 2', 'computed', NULL, 'office'),
  ('fire_address_line_3', '{{FIRE_ADDRESS_LINE_3}}', NULL, 'Fire address line 3', 'computed', NULL, 'office'),

  -- Fee letter
  -- Area = Project Details Gross Plot Area (save_plot_details.grossPlotArea).
  ('gross_built_up_area_sqm', '{{GROSS_BUILT_UP_AREA_SQM}}', NULL, 'Gross plot area (sq.m.)', 'projects', 'save_plot_details->>grossPlotArea', 'other'),
  ('scrutiny_fee_amount', '{{SCRUTINY_FEE_AMOUNT}}', NULL, 'Scrutiny fee amount', 'computed', NULL, 'other'),
  ('scrutiny_fee_remarks', '{{SCRUTINY_FEE_REMARKS}}', NULL, 'Scrutiny fee remarks', 'computed', NULL, 'other'),
  ('fire_service_fee_amount', '{{FIRE_SERVICE_FEE_AMOUNT}}', NULL, 'Fire service fee amount', 'computed', NULL, 'other'),
  ('fire_service_fee_remarks', '{{FIRE_SERVICE_FEE_REMARKS}}', NULL, 'Fire service fee remarks', 'computed', NULL, 'other'),

  -- Architect contact (building details form)
  ('fire_arch_tel_no', '{{FIRE_ARCH_TEL_NO}}', NULL, 'Architect telephone', 'computed', NULL, 'consultant'),
  ('fire_arch_fax_no', '{{FIRE_ARCH_FAX_NO}}', NULL, 'Architect fax', 'computed', NULL, 'consultant'),
  ('fire_arch_email', '{{FIRE_ARCH_EMAIL}}', NULL, 'Architect email', 'computed', NULL, 'consultant'),

  -- Building parameters
  ('fire_building_rise', '{{FIRE_BUILDING_RISE}}', NULL, 'High rise / low rise', 'computed', NULL, 'other'),
  ('fire_total_floors', '{{FIRE_TOTAL_FLOORS}}', NULL, 'Total floors description', 'computed', NULL, 'other'),
  ('fire_occupancy_group', '{{FIRE_OCCUPANCY_GROUP}}', NULL, 'Occupancy group', 'computed', NULL, 'other'),
  ('fire_proposal_nature', '{{FIRE_PROPOSAL_NATURE}}', NULL, 'Fresh / amendment / alteration', 'computed', NULL, 'other'),
  ('fire_dcr_scheme', '{{FIRE_DCR_SCHEME}}', NULL, 'Proposal under DCR scheme', 'computed', NULL, 'other'),
  ('fire_means_of_access', '{{FIRE_MEANS_OF_ACCESS}}', NULL, 'Means of access', 'computed', NULL, 'other'),
  ('fire_os_north', '{{FIRE_OS_NORTH}}', NULL, 'Open space North', 'computed', NULL, 'other'),
  ('fire_os_south', '{{FIRE_OS_SOUTH}}', NULL, 'Open space South', 'computed', NULL, 'other'),
  ('fire_os_east', '{{FIRE_OS_EAST}}', NULL, 'Open space East', 'computed', NULL, 'other'),
  ('fire_os_west', '{{FIRE_OS_WEST}}', NULL, 'Open space West', 'computed', NULL, 'other'),
  ('fire_pod_n_bldg', '{{FIRE_POD_N_BLDG}}', NULL, 'Podium N bldg→podium', 'computed', NULL, 'other'),
  ('fire_pod_n_bound', '{{FIRE_POD_N_BOUND}}', NULL, 'Podium N podium→boundary', 'computed', NULL, 'other'),
  ('fire_pod_n_total', '{{FIRE_POD_N_TOTAL}}', NULL, 'Podium N bldg→boundary', 'computed', NULL, 'other'),
  ('fire_pod_s_bldg', '{{FIRE_POD_S_BLDG}}', NULL, 'Podium S bldg→podium', 'computed', NULL, 'other'),
  ('fire_pod_s_bound', '{{FIRE_POD_S_BOUND}}', NULL, 'Podium S podium→boundary', 'computed', NULL, 'other'),
  ('fire_pod_s_total', '{{FIRE_POD_S_TOTAL}}', NULL, 'Podium S bldg→boundary', 'computed', NULL, 'other'),
  ('fire_pod_e_bldg', '{{FIRE_POD_E_BLDG}}', NULL, 'Podium E bldg→podium', 'computed', NULL, 'other'),
  ('fire_pod_e_bound', '{{FIRE_POD_E_BOUND}}', NULL, 'Podium E podium→boundary', 'computed', NULL, 'other'),
  ('fire_pod_e_total', '{{FIRE_POD_E_TOTAL}}', NULL, 'Podium E bldg→boundary', 'computed', NULL, 'other'),
  ('fire_pod_w_bldg', '{{FIRE_POD_W_BLDG}}', NULL, 'Podium W bldg→podium', 'computed', NULL, 'other'),
  ('fire_pod_w_bound', '{{FIRE_POD_W_BOUND}}', NULL, 'Podium W podium→boundary', 'computed', NULL, 'other'),
  ('fire_pod_w_total', '{{FIRE_POD_W_TOTAL}}', NULL, 'Podium W bldg→boundary', 'computed', NULL, 'other'),
  ('fire_staircases', '{{FIRE_STAIRCASES}}', NULL, 'Staircases and width', 'computed', NULL, 'other'),
  ('fire_travel_distance', '{{FIRE_TRAVEL_DISTANCE}}', NULL, 'Travel distance', 'computed', NULL, 'other'),
  ('fire_lifts_nos', '{{FIRE_LIFTS_NOS}}', NULL, 'Number of lifts', 'computed', NULL, 'other'),
  ('fire_fire_lifts_nos', '{{FIRE_FIRE_LIFTS_NOS}}', NULL, 'Number of fire lifts', 'computed', NULL, 'other'),
  ('fire_lift_lobby_ventilation', '{{FIRE_LIFT_LOBBY_VENTILATION}}', NULL, 'Lift lobby ventilation', 'computed', NULL, 'other'),
  ('fire_podium_nos', '{{FIRE_PODIUM_NOS}}', NULL, 'No of podium', 'computed', NULL, 'other'),
  ('fire_podium_staircases', '{{FIRE_PODIUM_STAIRCASES}}', NULL, 'Podium staircases', 'computed', NULL, 'other'),
  ('fire_podium_ramp', '{{FIRE_PODIUM_RAMP}}', NULL, 'Podium ramp and width', 'computed', NULL, 'other'),
  ('fire_podium_car_lifts', '{{FIRE_PODIUM_CAR_LIFTS}}', NULL, 'Podium car lifts', 'computed', NULL, 'other'),
  ('fire_basement_count', '{{FIRE_BASEMENT_COUNT}}', NULL, 'No of basements', 'computed', NULL, 'other'),
  ('fire_basement_1_depth', '{{FIRE_BASEMENT_1_DEPTH}}', NULL, '1st basement depth', 'computed', NULL, 'other'),
  ('fire_basement_2_depth', '{{FIRE_BASEMENT_2_DEPTH}}', NULL, '2nd basement depth', 'computed', NULL, 'other'),
  ('fire_basement_3_depth', '{{FIRE_BASEMENT_3_DEPTH}}', NULL, '3rd basement depth', 'computed', NULL, 'other'),
  ('fire_basement_1_use', '{{FIRE_BASEMENT_1_USE}}', NULL, '1st basement use', 'computed', NULL, 'other'),
  ('fire_basement_2_use', '{{FIRE_BASEMENT_2_USE}}', NULL, '2nd basement use', 'computed', NULL, 'other'),
  ('fire_basement_3_use', '{{FIRE_BASEMENT_3_USE}}', NULL, '3rd basement use', 'computed', NULL, 'other'),
  ('fire_basement_staircases', '{{FIRE_BASEMENT_STAIRCASES}}', NULL, 'Basement staircases', 'computed', NULL, 'other'),
  ('fire_basement_travel_distance', '{{FIRE_BASEMENT_TRAVEL_DISTANCE}}', NULL, 'Basement travel distance', 'computed', NULL, 'other'),
  ('fire_basement_ramp', '{{FIRE_BASEMENT_RAMP}}', NULL, 'Basement ramp', 'computed', NULL, 'other'),
  ('fire_basement_car_lifts', '{{FIRE_BASEMENT_CAR_LIFTS}}', NULL, 'Basement car lifts', 'computed', NULL, 'other'),
  ('fire_basement_ventilation', '{{FIRE_BASEMENT_VENTILATION}}', NULL, 'Basement ventilation', 'computed', NULL, 'other'),
  ('fire_basement_compartmentation', '{{FIRE_BASEMENT_COMPARTMENTATION}}', NULL, 'Basement compartmentation', 'computed', NULL, 'other'),
  ('fire_refuge_summary', '{{FIRE_REFUGE_SUMMARY}}', NULL, 'Refuge area summary', 'computed', NULL, 'other'),
  ('fire_refuge_1_floor', '{{FIRE_REFUGE_1_FLOOR}}', NULL, 'Refuge row 1 floor', 'computed', NULL, 'other'),
  ('fire_refuge_1_reqd', '{{FIRE_REFUGE_1_REQD}}', NULL, 'Refuge row 1 required', 'computed', NULL, 'other'),
  ('fire_refuge_1_proposed', '{{FIRE_REFUGE_1_PROPOSED}}', NULL, 'Refuge row 1 proposed', 'computed', NULL, 'other'),
  ('fire_refuge_1_height', '{{FIRE_REFUGE_1_HEIGHT}}', NULL, 'Refuge row 1 height', 'computed', NULL, 'other'),
  ('fire_refuge_2_floor', '{{FIRE_REFUGE_2_FLOOR}}', NULL, 'Refuge row 2 floor', 'computed', NULL, 'other'),
  ('fire_refuge_2_reqd', '{{FIRE_REFUGE_2_REQD}}', NULL, 'Refuge row 2 required', 'computed', NULL, 'other'),
  ('fire_refuge_2_proposed', '{{FIRE_REFUGE_2_PROPOSED}}', NULL, 'Refuge row 2 proposed', 'computed', NULL, 'other'),
  ('fire_refuge_2_height', '{{FIRE_REFUGE_2_HEIGHT}}', NULL, 'Refuge row 2 height', 'computed', NULL, 'other'),
  ('fire_refuge_mid_landing', '{{FIRE_REFUGE_MID_LANDING}}', NULL, 'Refuge mid-landing levels', 'computed', NULL, 'other'),
  ('fire_electric_substation', '{{FIRE_ELECTRIC_SUBSTATION}}', NULL, 'Electric sub-station location', 'computed', NULL, 'other'),
  ('fire_electric_meter_room', '{{FIRE_ELECTRIC_METER_ROOM}}', NULL, 'Electric meter room location', 'computed', NULL, 'other'),
  ('fire_electrical_duct', '{{FIRE_ELECTRICAL_DUCT}}', NULL, 'Electrical duct opening', 'computed', NULL, 'other'),
  ('fire_fire_duct', '{{FIRE_FIRE_DUCT}}', NULL, 'Fire duct opening', 'computed', NULL, 'other'),
  ('fire_ug_tank', '{{FIRE_UG_TANK}}', NULL, 'Underground water tank', 'computed', NULL, 'other'),
  ('fire_oh_tank', '{{FIRE_OH_TANK}}', NULL, 'Overhead water tank', 'computed', NULL, 'other'),
  ('fire_dg_set', '{{FIRE_DG_SET}}', NULL, 'DG set space', 'computed', NULL, 'other'),
  ('fire_trees', '{{FIRE_TREES}}', NULL, 'Trees on plans', 'computed', NULL, 'other'),
  ('fire_glass_facade', '{{FIRE_GLASS_FACADE}}', NULL, 'Glass façade proposed', 'computed', NULL, 'other'),
  ('fire_pump_room', '{{FIRE_PUMP_ROOM}}', NULL, 'Pump room', 'computed', NULL, 'other'),
  ('fire_panel_boards', '{{FIRE_PANEL_BOARDS}}', NULL, 'Fire panel boards', 'computed', NULL, 'other'),
  ('fire_alt_power', '{{FIRE_ALT_POWER}}', NULL, 'Alternate power supply', 'computed', NULL, 'other'),
  ('fire_external_evacuation', '{{FIRE_EXTERNAL_EVACUATION}}', NULL, 'External evacuation / fireman lift', 'computed', NULL, 'other'),
  ('fire_check_floor', '{{FIRE_CHECK_FLOOR}}', NULL, 'Fire check floor', 'computed', NULL, 'other'),
  ('fire_control_room', '{{FIRE_CONTROL_ROOM}}', NULL, 'Fire control room', 'computed', NULL, 'other')
ON CONFLICT (id) DO UPDATE SET
  token = EXCLUDED.token,
  label = EXCLUDED.label,
  source_table = EXCLUDED.source_table,
  source_column = EXCLUDED.source_column,
  ui_group = EXCLUDED.ui_group,
  updated_at = now();

-- Fee calculation letter placeholders
INSERT INTO public.application_document_placeholders
  (document_id, placeholder_id, required, sort_order, section_label)
SELECT d.id, v.placeholder_id, false, v.sort_order, v.section_label
FROM public.application_documents d
CROSS JOIN (
  VALUES
    ('letter_date', 10, 'Date'),
    ('fire_officer_name', 20, 'Addressee'),
    ('fire_organisation', 30, 'Addressee'),
    ('fire_address_line_1', 40, 'Addressee'),
    ('fire_address_line_2', 50, 'Addressee'),
    ('fire_address_line_3', 60, 'Addressee'),
    ('plot_cs_cts_no', 70, 'Project'),
    ('village_division', 80, 'Project'),
    ('street', 90, 'Project'),
    ('ward', 100, 'Project'),
    ('planning_authority', 105, 'Reference'),
    ('proposal_number', 110, 'Reference'),
    ('architect_ls_name', 120, 'Consultant'),
    ('architect_or_ls_role', 130, 'Consultant'),
    ('architect_or_ls_reg_label', 140, 'Consultant'),
    ('architect_ls_reg_no', 150, 'Consultant'),
    ('architect_ls_office', 160, 'Consultant'),
    ('owner_firm', 170, 'Client'),
    ('proposed_work', 180, 'Proposal'),
    ('gross_built_up_area_sqm', 190, 'Fees'),
    ('height_of_building', 200, 'Fees'),
    ('scrutiny_fee_amount', 210, 'Fees'),
    ('scrutiny_fee_remarks', 220, 'Fees'),
    ('fire_service_fee_amount', 230, 'Fees'),
    ('fire_service_fee_remarks', 240, 'Fees')
) AS v(placeholder_id, sort_order, section_label)
WHERE d.slug = 'provisional_fire_noc_fee_calculation'
ON CONFLICT (document_id, placeholder_id) DO UPDATE SET
  section_label = EXCLUDED.section_label,
  sort_order = EXCLUDED.sort_order,
  required = EXCLUDED.required;

-- Building details form placeholders
INSERT INTO public.application_document_placeholders
  (document_id, placeholder_id, required, sort_order, section_label)
SELECT d.id, v.placeholder_id, false, v.sort_order, v.section_label
FROM public.application_documents d
CROSS JOIN (
  VALUES
    ('architect_ls_name', 10, 'Consultant'),
    ('architect_ls_office', 20, 'Consultant'),
    ('architect_address_line_1', 30, 'Consultant'),
    ('architect_address_line_2', 40, 'Consultant'),
    ('architect_address_line_3', 50, 'Consultant'),
    ('fire_arch_tel_no', 60, 'Consultant'),
    ('fire_arch_fax_no', 70, 'Consultant'),
    ('fire_arch_email', 80, 'Consultant'),
    ('architect_ls_reg_no', 90, 'Consultant'),
    ('architect_or_ls_role', 100, 'Consultant'),
    ('architect_or_ls_reg_label', 110, 'Consultant'),
    ('fire_building_rise', 120, 'Building parameters'),
    ('height_of_building', 130, 'Building parameters'),
    ('fire_total_floors', 140, 'Building parameters'),
    ('fire_occupancy_group', 150, 'Building parameters'),
    ('fire_proposal_nature', 160, 'Building parameters'),
    ('fire_dcr_scheme', 170, 'Building parameters'),
    ('gross_built_up_area_sqm', 180, 'Building parameters'),
    ('fire_means_of_access', 190, 'Building parameters'),
    ('fire_os_north', 200, 'Open spaces'),
    ('fire_os_south', 210, 'Open spaces'),
    ('fire_os_east', 220, 'Open spaces'),
    ('fire_os_west', 230, 'Open spaces'),
    ('fire_pod_n_bldg', 240, 'Open spaces'),
    ('fire_pod_n_bound', 250, 'Open spaces'),
    ('fire_pod_n_total', 260, 'Open spaces'),
    ('fire_pod_s_bldg', 270, 'Open spaces'),
    ('fire_pod_s_bound', 280, 'Open spaces'),
    ('fire_pod_s_total', 290, 'Open spaces'),
    ('fire_pod_e_bldg', 300, 'Open spaces'),
    ('fire_pod_e_bound', 310, 'Open spaces'),
    ('fire_pod_e_total', 320, 'Open spaces'),
    ('fire_pod_w_bldg', 330, 'Open spaces'),
    ('fire_pod_w_bound', 340, 'Open spaces'),
    ('fire_pod_w_total', 350, 'Open spaces'),
    ('fire_staircases', 360, 'Egress / lifts'),
    ('fire_travel_distance', 370, 'Egress / lifts'),
    ('fire_lifts_nos', 380, 'Egress / lifts'),
    ('fire_fire_lifts_nos', 390, 'Egress / lifts'),
    ('fire_lift_lobby_ventilation', 400, 'Egress / lifts'),
    ('fire_podium_nos', 410, 'Podium'),
    ('fire_podium_staircases', 420, 'Podium'),
    ('fire_podium_ramp', 430, 'Podium'),
    ('fire_podium_car_lifts', 440, 'Podium'),
    ('fire_basement_count', 450, 'Basement'),
    ('fire_basement_1_depth', 460, 'Basement'),
    ('fire_basement_2_depth', 470, 'Basement'),
    ('fire_basement_3_depth', 480, 'Basement'),
    ('fire_basement_1_use', 490, 'Basement'),
    ('fire_basement_2_use', 500, 'Basement'),
    ('fire_basement_3_use', 510, 'Basement'),
    ('fire_basement_staircases', 520, 'Basement'),
    ('fire_basement_travel_distance', 530, 'Basement'),
    ('fire_basement_ramp', 540, 'Basement'),
    ('fire_basement_car_lifts', 550, 'Basement'),
    ('fire_basement_ventilation', 560, 'Basement'),
    ('fire_basement_compartmentation', 570, 'Basement'),
    ('fire_refuge_summary', 580, 'Refuge'),
    ('fire_refuge_1_floor', 590, 'Refuge'),
    ('fire_refuge_1_reqd', 600, 'Refuge'),
    ('fire_refuge_1_proposed', 610, 'Refuge'),
    ('fire_refuge_1_height', 620, 'Refuge'),
    ('fire_refuge_2_floor', 630, 'Refuge'),
    ('fire_refuge_2_reqd', 640, 'Refuge'),
    ('fire_refuge_2_proposed', 650, 'Refuge'),
    ('fire_refuge_2_height', 660, 'Refuge'),
    ('fire_refuge_mid_landing', 670, 'Refuge'),
    ('fire_electric_substation', 680, 'Services'),
    ('fire_electric_meter_room', 690, 'Services'),
    ('fire_electrical_duct', 700, 'Services'),
    ('fire_fire_duct', 710, 'Services'),
    ('fire_ug_tank', 720, 'Services'),
    ('fire_oh_tank', 730, 'Services'),
    ('fire_dg_set', 740, 'Services'),
    ('fire_trees', 750, 'Services'),
    ('parking_required_nos', 760, 'Services'),
    ('fire_glass_facade', 770, 'Services'),
    ('fire_pump_room', 780, 'Services'),
    ('fire_panel_boards', 790, 'Services'),
    ('fire_alt_power', 800, 'Services'),
    ('fire_external_evacuation', 810, 'Services'),
    ('fire_check_floor', 820, 'Services'),
    ('fire_control_room', 830, 'Services')
) AS v(placeholder_id, sort_order, section_label)
WHERE d.slug = 'provisional_fire_noc_building_details'
ON CONFLICT (document_id, placeholder_id) DO UPDATE SET
  section_label = EXCLUDED.section_label,
  sort_order = EXCLUDED.sort_order,
  required = EXCLUDED.required;
