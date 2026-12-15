-- Licence to Work the Lift (Form B series): letter-field accordion section_label.
-- Does not change show_letterhead / show_qrcode (remain false).

-- Form B — Completion Notice / Licence Application
INSERT INTO public.application_document_placeholders
  (document_id, placeholder_id, required, sort_order, section_label)
SELECT d.id, v.placeholder_id, false, v.sort_order, v.section_label
FROM public.application_documents d
CROSS JOIN (
  VALUES
    ('lift_division', 10, 'Addressee'),
    ('site_address', 20, 'Subject'),
    ('lift_letter_no', 30, 'Reference'),
    ('lift_letter_date', 40, 'Reference'),
    ('lift_circle', 50, 'Reference'),
    ('lift_completion_date', 60, 'Proposal'),
    ('lift_completion_year', 70, 'Proposal'),
    ('lift_fee', 80, 'Proposal'),
    ('lift_treasury', 90, 'Proposal'),
    ('client_name', 100, 'Client')
) AS v(placeholder_id, sort_order, section_label)
WHERE d.slug = 'lift_form_b'
ON CONFLICT (document_id, placeholder_id) DO UPDATE SET
  section_label = EXCLUDED.section_label,
  sort_order = EXCLUDED.sort_order;

-- Form B-1 — Lift Contractor Certificate
INSERT INTO public.application_document_placeholders
  (document_id, placeholder_id, required, sort_order, section_label)
SELECT d.id, v.placeholder_id, false, v.sort_order, v.section_label
FROM public.application_documents d
CROSS JOIN (
  VALUES
    ('lift_division', 10, 'Addressee'),
    ('lift_ei_address', 20, 'Addressee'),
    ('site_address', 30, 'Subject'),
    ('lift_contract_no', 40, 'Reference'),
    ('lift_contract_date', 50, 'Reference'),
    ('lift_client', 60, 'Reference'),
    ('lift_lift_maker', 70, 'Reference'),
    ('lift_company_name', 80, 'Consultant'),
    ('lift_contractor_sign', 90, 'Consultant')
) AS v(placeholder_id, sort_order, section_label)
WHERE d.slug = 'lift_form_b1'
ON CONFLICT (document_id, placeholder_id) DO UPDATE SET
  section_label = EXCLUDED.section_label,
  sort_order = EXCLUDED.sort_order;

-- Form B-2 — Certificate of 17 Conditions
INSERT INTO public.application_document_placeholders
  (document_id, placeholder_id, required, sort_order, section_label)
SELECT d.id, v.placeholder_id, false, v.sort_order, v.section_label
FROM public.application_documents d
CROSS JOIN (
  VALUES
    ('lift_division', 10, 'Addressee'),
    ('lift_ei_address', 20, 'Addressee'),
    ('site_address', 30, 'Subject'),
    ('lift_lift_company', 40, 'Reference'),
    ('lift_contract_no', 50, 'Reference'),
    ('lift_a_form_no', 60, 'Reference'),
    ('lift_earth_ohms', 70, 'Proposal'),
    ('lift_signatory', 80, 'Consultant')
) AS v(placeholder_id, sort_order, section_label)
WHERE d.slug = 'lift_form_b2'
ON CONFLICT (document_id, placeholder_id) DO UPDATE SET
  section_label = EXCLUDED.section_label,
  sort_order = EXCLUDED.sort_order;

-- Form B-3 — Inspection Report (grouped by form sections)
INSERT INTO public.application_document_placeholders
  (document_id, placeholder_id, required, sort_order, section_label)
SELECT d.id, v.placeholder_id, false, v.sort_order, v.section_label
FROM public.application_documents d
CROSS JOIN (
  VALUES
    ('lift_b3_insp_date', 10, 'Header'),
    ('lift_b3_owner', 20, 'Header'),
    ('site_address', 30, 'Header'),
    ('lift_b3_contractor', 40, 'Header'),
    ('lift_b3_officer', 50, 'Header'),
    ('lift_b3_intent', 60, 'General'),
    ('lift_b3_type', 70, 'General'),
    ('lift_b3_drive', 80, 'General'),
    ('lift_b3_machine', 90, 'General'),
    ('lift_b3_kg', 100, 'General'),
    ('lift_b3_persons', 110, 'General'),
    ('lift_b3_speed', 120, 'General'),
    ('lift_b3_floors', 130, 'General'),
    ('lift_b3_stops', 140, 'General'),
    ('lift_b3_landings', 150, 'General'),
    ('lift_b3_control', 160, 'General'),
    ('lift_b3_height', 170, 'General'),
    ('lift_b3_fire', 180, 'General'),
    ('lift_b3_pit_w', 190, 'Lift Pit'),
    ('lift_b3_pit_d', 200, 'Lift Pit'),
    ('lift_b3_pit_h', 210, 'Lift Pit'),
    ('lift_b3_buffer', 220, 'Lift Pit'),
    ('lift_b3_car_qty', 230, 'Lift Pit'),
    ('lift_b3_car_buff', 240, 'Lift Pit'),
    ('lift_b3_cwt_qty', 250, 'Lift Pit'),
    ('lift_b3_cwt_buff', 260, 'Lift Pit'),
    ('lift_b3_car_bottom', 270, 'Lift Pit'),
    ('lift_b3_cwt_bottom', 280, 'Lift Pit'),
    ('lift_b3_basement', 290, 'Lift Pit'),
    ('lift_b3_encl', 300, 'Car'),
    ('lift_b3_push', 310, 'Car'),
    ('lift_b3_indicator', 320, 'Car'),
    ('lift_b3_cargate', 330, 'Car'),
    ('lift_b3_car_gate_condition', 340, 'Car'),
    ('lift_b3_car_contact', 350, 'Car'),
    ('lift_b3_landinggate', 360, 'Car'),
    ('lift_b3_landing_condition', 370, 'Car'),
    ('lift_b3_landing_contact', 380, 'Car'),
    ('lift_b3_entr_w', 390, 'Car'),
    ('lift_b3_entr_h', 400, 'Car'),
    ('lift_b3_car_w', 410, 'Car'),
    ('lift_b3_car_d', 420, 'Car'),
    ('lift_b3_car_h', 430, 'Car'),
    ('lift_b3_car_area', 440, 'Car'),
    ('lift_b3_sill_gap', 450, 'Car'),
    ('lift_b3_car_top', 460, 'Lift shaft / Car Top'),
    ('lift_b3_shaft_left', 470, 'Lift shaft / Car Top'),
    ('lift_b3_shaft_right', 480, 'Lift shaft / Car Top'),
    ('lift_b3_shaft', 490, 'Lift shaft / Car Top'),
    ('lift_b3_car_t1', 500, 'Lift shaft / Car Top'),
    ('lift_b3_car_t2', 510, 'Lift shaft / Car Top'),
    ('lift_b3_car_t3', 520, 'Lift shaft / Car Top'),
    ('lift_b3_cwt_t1', 530, 'Lift shaft / Car Top'),
    ('lift_b3_cwt_t2', 540, 'Lift shaft / Car Top'),
    ('lift_b3_cwt_t3', 550, 'Lift shaft / Car Top'),
    ('lift_b3_guide_left1', 560, 'Lift shaft / Car Top'),
    ('lift_b3_guide_left2', 570, 'Lift shaft / Car Top'),
    ('lift_b3_guide_right1', 580, 'Lift shaft / Car Top'),
    ('lift_b3_guide_right2', 590, 'Lift shaft / Car Top'),
    ('lift_b3_cwt_gap', 600, 'Lift shaft / Car Top'),
    ('lift_b3_elcb_make', 610, 'Machine Room'),
    ('lift_b3_elcb_current', 620, 'Machine Room'),
    ('lift_b3_elcb_ma', 630, 'Machine Room'),
    ('lift_b3_mcb', 640, 'Machine Room'),
    ('lift_b3_mcb_current', 650, 'Machine Room'),
    ('lift_b3_aux_make', 660, 'Machine Room'),
    ('lift_b3_aux_current', 670, 'Machine Room'),
    ('lift_b3_aux_ma', 680, 'Machine Room'),
    ('lift_b3_mc_make', 690, 'Machine Room'),
    ('lift_b3_mc_capacity', 700, 'Machine Room'),
    ('lift_b3_mc_sr', 710, 'Machine Room'),
    ('lift_b3_mc_current', 720, 'Machine Room'),
    ('lift_b3_mc_voltage', 730, 'Machine Room'),
    ('lift_b3_mc_speed', 740, 'Machine Room'),
    ('lift_b3_space_front', 750, 'Machine Room'),
    ('lift_b3_space_back', 760, 'Machine Room'),
    ('lift_b3_space_right', 770, 'Machine Room'),
    ('lift_b3_space_left', 780, 'Machine Room'),
    ('lift_b3_rope_nos', 790, 'Machine Room'),
    ('lift_b3_rope_dia', 800, 'Machine Room'),
    ('lift_b3_belt_nos', 810, 'Machine Room'),
    ('lift_b3_belt_w', 820, 'Machine Room'),
    ('lift_b3_belt_h', 830, 'Machine Room')
) AS v(placeholder_id, sort_order, section_label)
WHERE d.slug = 'lift_form_b3'
ON CONFLICT (document_id, placeholder_id) DO UPDATE SET
  section_label = EXCLUDED.section_label,
  sort_order = EXCLUDED.sort_order;

-- Form B-4 — Licence for Working of the Lift
INSERT INTO public.application_document_placeholders
  (document_id, placeholder_id, required, sort_order, section_label)
SELECT d.id, v.placeholder_id, false, v.sort_order, v.section_label
FROM public.application_documents d
CROSS JOIN (
  VALUES
    ('lift_office', 10, 'Office'),
    ('lift_office2', 20, 'Office'),
    ('lift_reg_no', 30, 'Licence'),
    ('lift_license_no', 40, 'Licence'),
    ('lift_fire', 50, 'Licence'),
    ('lift_kind', 60, 'Licence'),
    ('client_name', 70, 'Client'),
    ('lift_owner_address', 80, 'Client'),
    ('lift_lift_no', 90, 'Proposal'),
    ('site_address', 100, 'Proposal'),
    ('lift_make', 110, 'Lift details'),
    ('lift_hp', 120, 'Lift details'),
    ('lift_drive', 130, 'Lift details'),
    ('lift_capacity', 140, 'Lift details'),
    ('lift_speed', 150, 'Lift details'),
    ('lift_stops', 160, 'Lift details'),
    ('lift_division', 170, 'Office'),
    ('lift_circle', 180, 'Office')
) AS v(placeholder_id, sort_order, section_label)
WHERE d.slug = 'lift_form_b4'
ON CONFLICT (document_id, placeholder_id) DO UPDATE SET
  section_label = EXCLUDED.section_label,
  sort_order = EXCLUDED.sort_order;
