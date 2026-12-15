-- Permission to Erect Lift: letter-field accordion section_label.
-- Does not change show_letterhead / show_qrcode (remain false).

-- Form A — Applicant
INSERT INTO public.application_document_placeholders
  (document_id, placeholder_id, required, sort_order, section_label)
SELECT d.id, v.placeholder_id, false, v.sort_order, v.section_label
FROM public.application_documents d
CROSS JOIN (
  VALUES
    ('lift_ei_line1', 10, 'Addressee'),
    ('lift_ei_line2', 20, 'Addressee'),
    ('lift_ei_pin', 30, 'Addressee'),
    ('lift_owner_address', 40, 'Client'),
    ('lift_owner_address2', 50, 'Client'),
    ('lift_owner_taluka', 60, 'Client'),
    ('lift_owner_dist', 70, 'Client'),
    ('lift_owner_pin', 80, 'Client'),
    ('lift_agent_owner', 90, 'Client'),
    ('site_address', 100, 'Proposal'),
    ('lift_premises2', 110, 'Proposal'),
    ('lift_prem_taluka', 120, 'Proposal'),
    ('lift_prem_dist', 130, 'Proposal'),
    ('lift_prem_pin', 140, 'Proposal'),
    ('lift_prevlic', 150, 'Proposal'),
    ('lift_prevlic_details', 160, 'Proposal'),
    ('lift_lift_firm', 170, 'Lift details'),
    ('lift_lift_make', 180, 'Lift details'),
    ('lift_lifttype', 190, 'Lift details'),
    ('lift_rated_capacity', 200, 'Lift details'),
    ('lift_speed', 210, 'Lift details'),
    ('lift_passengers', 220, 'Lift details'),
    ('lift_total_weight', 230, 'Lift details'),
    ('lift_counter_weight', 240, 'Lift details'),
    ('lift_cable_nos', 250, 'Lift details'),
    ('lift_cable_mm', 260, 'Lift details'),
    ('lift_bottom_clearance', 270, 'Lift details'),
    ('lift_top_clearance', 280, 'Lift details'),
    ('lift_overhead_details', 290, 'Lift details'),
    ('client_name', 300, 'Client')
) AS v(placeholder_id, sort_order, section_label)
WHERE d.slug = 'lift_form_a'
ON CONFLICT (document_id, placeholder_id) DO UPDATE SET
  section_label = EXCLUDED.section_label,
  sort_order = EXCLUDED.sort_order;

-- Form A-1 — Lift Contractor Declaration
INSERT INTO public.application_document_placeholders
  (document_id, placeholder_id, required, sort_order, section_label)
SELECT d.id, v.placeholder_id, false, v.sort_order, v.section_label
FROM public.application_documents d
CROSS JOIN (
  VALUES
    ('letter_date', 10, 'Date'),
    ('lift_ei_address1', 20, 'Addressee'),
    ('lift_ei_address2', 30, 'Addressee'),
    ('lift_ei_pin', 40, 'Addressee'),
    ('lift_lifts_installation_stage', 50, 'Proposal'),
    ('lift_contractor_name', 60, 'Consultant')
) AS v(placeholder_id, sort_order, section_label)
WHERE d.slug = 'lift_form_a1'
ON CONFLICT (document_id, placeholder_id) DO UPDATE SET
  section_label = EXCLUDED.section_label,
  sort_order = EXCLUDED.sort_order;

-- Form A-2 — Scrutiny / Check List
INSERT INTO public.application_document_placeholders
  (document_id, placeholder_id, required, sort_order, section_label)
SELECT d.id, v.placeholder_id, false, v.sort_order, v.section_label
FROM public.application_documents d
CROSS JOIN (
  VALUES
    ('lift_a2_owner', 10, 'Header'),
    ('site_address', 20, 'Header'),
    ('lift_a2_contractor', 30, 'Header'),
    ('lift_a2_intent', 40, 'General'),
    ('lift_a2_type', 50, 'General'),
    ('lift_a2_drive', 60, 'General'),
    ('lift_a2_machine', 70, 'General'),
    ('lift_a2_kg', 80, 'General'),
    ('lift_a2_persons', 90, 'General'),
    ('lift_a2_speed', 100, 'General'),
    ('lift_a2_floors', 110, 'General'),
    ('lift_a2_stops', 120, 'General'),
    ('lift_a2_landings', 130, 'General'),
    ('lift_a2_control', 140, 'General'),
    ('lift_a2_height', 150, 'General'),
    ('lift_a2_fire', 160, 'General'),
    ('lift_a2_fire_perm', 170, 'General'),
    ('lift_a2_pit_w', 180, 'Lift Pit'),
    ('lift_a2_pit_d', 190, 'Lift Pit'),
    ('lift_a2_pit_h', 200, 'Lift Pit'),
    ('lift_a2_ladder', 210, 'Lift Pit'),
    ('lift_a2_buffer', 220, 'Lift Pit'),
    ('lift_a2_car_qty', 230, 'Lift Pit'),
    ('lift_a2_car_buff', 240, 'Lift Pit'),
    ('lift_a2_cwt_qty', 250, 'Lift Pit'),
    ('lift_a2_cwt_buff', 260, 'Lift Pit'),
    ('lift_a2_car_bottom', 270, 'Lift Pit'),
    ('lift_a2_cwt_bottom', 280, 'Lift Pit'),
    ('lift_a2_basement', 290, 'Lift Pit'),
    ('lift_a2_encl', 300, 'Car'),
    ('lift_a2_cargate', 310, 'Car'),
    ('lift_a2_landinggate', 320, 'Car'),
    ('lift_a2_entr_w', 330, 'Car'),
    ('lift_a2_entr_h', 340, 'Car'),
    ('lift_a2_car_w', 350, 'Car'),
    ('lift_a2_car_d', 360, 'Car'),
    ('lift_a2_car_h', 370, 'Car'),
    ('lift_a2_car_area', 380, 'Car'),
    ('lift_a2_car_top', 390, 'Lift shaft / Car Top'),
    ('lift_a2_shaft_left', 400, 'Lift shaft / Car Top'),
    ('lift_a2_shaft_right', 410, 'Lift shaft / Car Top'),
    ('lift_a2_shaft', 420, 'Lift shaft / Car Top'),
    ('lift_a2_car_t1', 430, 'Lift shaft / Car Top'),
    ('lift_a2_car_t2', 440, 'Lift shaft / Car Top'),
    ('lift_a2_car_t3', 450, 'Lift shaft / Car Top'),
    ('lift_a2_cwt_t1', 460, 'Lift shaft / Car Top'),
    ('lift_a2_cwt_t2', 470, 'Lift shaft / Car Top'),
    ('lift_a2_cwt_t3', 480, 'Lift shaft / Car Top'),
    ('lift_a2_drive_loc', 490, 'Machine Room'),
    ('lift_a2_mr_w', 500, 'Machine Room'),
    ('lift_a2_mr_d', 510, 'Machine Room'),
    ('lift_a2_mr_h', 520, 'Machine Room'),
    ('lift_a2_door_w', 530, 'Machine Room'),
    ('lift_a2_door_h', 540, 'Machine Room'),
    ('lift_a2_mr_height', 550, 'Machine Room'),
    ('lift_a2_limit', 560, 'Machine Room'),
    ('lift_a2_switchpos', 570, 'Machine Room'),
    ('lift_a2_governor', 580, 'Machine Room'),
    ('lift_a2_space_machine', 590, 'Machine Room'),
    ('lift_a2_windows', 600, 'Machine Room'),
    ('lift_a2_space_controller', 610, 'Machine Room'),
    ('lift_a2_arc', 620, 'Machine Room'),
    ('lift_a2_rope_nos', 630, 'Machine Room'),
    ('lift_a2_rope_dia', 640, 'Machine Room'),
    ('lift_a2_rope_constr', 650, 'Machine Room'),
    ('lift_a2_belt_nos', 660, 'Machine Room'),
    ('lift_a2_belt_w', 670, 'Machine Room'),
    ('lift_a2_belt_h', 680, 'Machine Room'),
    ('lift_a2_independent', 690, 'Machine Room')
) AS v(placeholder_id, sort_order, section_label)
WHERE d.slug = 'lift_form_a2'
ON CONFLICT (document_id, placeholder_id) DO UPDATE SET
  section_label = EXCLUDED.section_label,
  sort_order = EXCLUDED.sort_order;

-- Form A-3 — Permission to Erect Lift
INSERT INTO public.application_document_placeholders
  (document_id, placeholder_id, required, sort_order, section_label)
SELECT d.id, v.placeholder_id, false, v.sort_order, v.section_label
FROM public.application_documents d
CROSS JOIN (
  VALUES
    ('lift_circle', 10, 'Office'),
    ('lift_email', 20, 'Office'),
    ('lift_phone', 30, 'Office'),
    ('lift_office_address', 40, 'Office'),
    ('lift_reg_no', 50, 'Reference'),
    ('letter_date', 60, 'Date'),
    ('lift_owner_name_address', 70, 'Addressee'),
    ('lift_owner_name_address2', 80, 'Addressee'),
    ('lift_owner_name_address3', 90, 'Addressee'),
    ('lift_lift_no', 100, 'Subject'),
    ('site_address', 110, 'Subject'),
    ('lift_reference', 120, 'Reference'),
    ('lift_ei_name', 130, 'Proposal'),
    ('lift_lift_no2', 140, 'Proposal'),
    ('lift_valid_from', 150, 'Proposal'),
    ('lift_valid_to', 160, 'Proposal'),
    ('lift_valid_to2', 170, 'Proposal'),
    ('lift_valid_from2', 180, 'Proposal'),
    ('lift_stops', 190, 'Proposal'),
    ('lift_division', 200, 'Office'),
    ('lift_se_name', 210, 'Office'),
    ('lift_regional_circle', 220, 'Office')
) AS v(placeholder_id, sort_order, section_label)
WHERE d.slug = 'lift_form_a3'
ON CONFLICT (document_id, placeholder_id) DO UPDATE SET
  section_label = EXCLUDED.section_label,
  sort_order = EXCLUDED.sort_order;

-- Architect Certificate
INSERT INTO public.application_document_placeholders
  (document_id, placeholder_id, required, sort_order, section_label)
SELECT d.id, v.placeholder_id, false, v.sort_order, v.section_label
FROM public.application_documents d
CROSS JOIN (
  VALUES
    ('lift_ref', 10, 'Reference'),
    ('letter_date', 20, 'Date'),
    ('project_title', 30, 'Project'),
    ('lift_building_line2', 40, 'Project'),
    ('lift_building_line3', 50, 'Project'),
    ('lift_ex_engineer', 60, 'Reference'),
    ('lift_district', 70, 'Reference'),
    ('lift_letter_no', 80, 'Reference'),
    ('lift_letter_date', 90, 'Reference'),
    ('lift_floors', 100, 'Proposal'),
    ('lift_total_floors', 110, 'Proposal'),
    ('building_height', 120, 'Proposal'),
    ('lift_architect_name_reg', 130, 'Consultant'),
    ('lift_ei_addr1', 140, 'Addressee'),
    ('lift_ei_addr2', 150, 'Addressee'),
    ('lift_ei_pin', 160, 'Addressee')
) AS v(placeholder_id, sort_order, section_label)
WHERE d.slug = 'lift_architect_certificate'
ON CONFLICT (document_id, placeholder_id) DO UPDATE SET
  section_label = EXCLUDED.section_label,
  sort_order = EXCLUDED.sort_order;

-- Structural Stability Certificate
INSERT INTO public.application_document_placeholders
  (document_id, placeholder_id, required, sort_order, section_label)
SELECT d.id, v.placeholder_id, false, v.sort_order, v.section_label
FROM public.application_documents d
CROSS JOIN (
  VALUES
    ('lift_ref', 10, 'Reference'),
    ('letter_date', 20, 'Date'),
    ('project_title', 30, 'Project'),
    ('lift_building_line2', 40, 'Project'),
    ('lift_building_line3', 50, 'Project'),
    ('lift_eebp', 60, 'Reference'),
    ('lift_district', 70, 'Reference'),
    ('lift_letter_no', 80, 'Reference'),
    ('lift_letter_date', 90, 'Reference'),
    ('lift_floors', 100, 'Proposal'),
    ('lift_glass_mm', 110, 'Proposal'),
    ('lift_engineer_name_reg', 120, 'Consultant'),
    ('lift_ei_addr1', 130, 'Addressee'),
    ('lift_ei_addr2', 140, 'Addressee'),
    ('lift_ei_pin', 150, 'Addressee')
) AS v(placeholder_id, sort_order, section_label)
WHERE d.slug = 'lift_structural_stability_certificate'
ON CONFLICT (document_id, placeholder_id) DO UPDATE SET
  section_label = EXCLUDED.section_label,
  sort_order = EXCLUDED.sort_order;
