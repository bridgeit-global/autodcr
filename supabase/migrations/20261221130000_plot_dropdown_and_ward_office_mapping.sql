-- Save Plot dropdown mapping and ward-to-office address mapping.
-- Office names and address lines stay in public.building_proposal_offices.

CREATE TABLE IF NOT EXISTS public.plot_dropdown_mapping (
  id bigint PRIMARY KEY,
  region text NOT NULL,
  zone text NOT NULL,
  ward text NOT NULL,
  plot_belongs_to text NOT NULL,
  village_name text NOT NULL,
  survey_number text
);

COMMENT ON TABLE public.plot_dropdown_mapping IS
  'Save Plot dropdown mapping: region, zone, ward, plot type, village/division/TPS schema, and survey/CS/CTS/F.P. number.';

CREATE INDEX IF NOT EXISTS plot_dropdown_mapping_location_idx
  ON public.plot_dropdown_mapping (region, zone, ward, plot_belongs_to, village_name, id);

CREATE INDEX IF NOT EXISTS plot_dropdown_mapping_ward_village_idx
  ON public.plot_dropdown_mapping (ward, plot_belongs_to, village_name, id);

ALTER TABLE public.plot_dropdown_mapping ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS plot_dropdown_mapping_select_authenticated ON public.plot_dropdown_mapping;
CREATE POLICY plot_dropdown_mapping_select_authenticated
  ON public.plot_dropdown_mapping
  FOR SELECT
  TO authenticated
  USING (true);

GRANT SELECT ON public.plot_dropdown_mapping TO authenticated;
GRANT ALL ON public.plot_dropdown_mapping TO service_role;

CREATE TABLE IF NOT EXISTS public.plot_ward_offices (
  ward text PRIMARY KEY,
  region text NOT NULL,
  zone text NOT NULL,
  building_proposal_office_id text NOT NULL,
  fire_consultant_office_id text NOT NULL
);

COMMENT ON TABLE public.plot_ward_offices IS
  'Ward to correspondence office mapping. Office ids match building_proposal_offices.id for building_proposal and fire_consultant.';

INSERT INTO public.plot_ward_offices
  (ward, region, zone, building_proposal_office_id, fire_consultant_office_id)
VALUES
  ('A Ward', 'City', 'Zone I', 'city', 'rcc_i'),
  ('B Ward', 'City', 'Zone I', 'city', 'rcc_i'),
  ('C Ward', 'City', 'Zone I', 'city', 'rcc_i'),
  ('D Ward', 'City', 'Zone I', 'city', 'rcc_i'),
  ('E Ward', 'City', 'Zone I', 'city', 'rcc_i'),
  ('F/N Ward', 'City', 'Zone II', 'city', 'rcc_ii'),
  ('F/S Ward', 'City', 'Zone II', 'city', 'rcc_ii'),
  ('G/N Ward', 'City', 'Zone II', 'city', 'rcc_ii'),
  ('G/S Ward', 'City', 'Zone II', 'city', 'rcc_ii'),
  ('H/E Ward', 'Western Suburb I', 'Zone III', 'western_i', 'rcc_iii'),
  ('H/W Ward', 'Western Suburb I', 'Zone III', 'western_i', 'rcc_iii'),
  ('K/E Ward', 'Western Suburb I', 'Zone III', 'western_i', 'rcc_iii'),
  ('K/W Ward', 'Western Suburb I', 'Zone IV', 'western_i', 'rcc_iii'),
  ('P/S Ward', 'Western Suburb II', 'Zone IV', 'western_ii', 'rcc_iv'),
  ('P/N Ward', 'Western Suburb II', 'Zone IV', 'western_ii', 'rcc_iv'),
  ('R/N Ward', 'Western Suburb II', 'Zone VII', 'western_ii', 'rcc_iv'),
  ('R/C Ward', 'Western Suburb II', 'Zone VII', 'western_ii', 'rcc_iv'),
  ('R/S Ward', 'Western Suburb II', 'Zone VII', 'western_ii', 'rcc_iv'),
  ('L Ward', 'Eastern', 'Zone V', 'eastern', 'rcc_v'),
  ('M/E Ward', 'Eastern', 'Zone V', 'eastern', 'rcc_v'),
  ('M/W Ward', 'Eastern', 'Zone V', 'eastern', 'rcc_v'),
  ('N Ward', 'Eastern', 'Zone VI', 'eastern', 'rcc_vi'),
  ('S Ward', 'Eastern', 'Zone VI', 'eastern', 'rcc_vi'),
  ('T Ward', 'Eastern', 'Zone VI', 'eastern', 'rcc_vi')
ON CONFLICT (ward) DO UPDATE
SET
  region = EXCLUDED.region,
  zone = EXCLUDED.zone,
  building_proposal_office_id = EXCLUDED.building_proposal_office_id,
  fire_consultant_office_id = EXCLUDED.fire_consultant_office_id;

ALTER TABLE public.plot_ward_offices ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS plot_ward_offices_select_authenticated ON public.plot_ward_offices;
CREATE POLICY plot_ward_offices_select_authenticated
  ON public.plot_ward_offices
  FOR SELECT
  TO authenticated
  USING (true);

GRANT SELECT ON public.plot_ward_offices TO authenticated;
GRANT ALL ON public.plot_ward_offices TO service_role;

-- Dropdown option lists returned as arrays so lists longer than the API row limit stay complete.
-- p_level: region | zone | ward | village | survey
CREATE OR REPLACE FUNCTION public.get_plot_dropdown_options(
  p_level text,
  p_region text DEFAULT NULL,
  p_zone text DEFAULT NULL,
  p_ward text DEFAULT NULL,
  p_plot_belongs_to text DEFAULT NULL,
  p_village_name text DEFAULT NULL
)
RETURNS text[]
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  result text[];
BEGIN
  IF p_level = 'region' THEN
    SELECT COALESCE(array_agg(value ORDER BY first_id), ARRAY[]::text[])
    INTO result
    FROM (
      SELECT region AS value, MIN(id) AS first_id
      FROM public.plot_dropdown_mapping
      GROUP BY region
    ) options;

  ELSIF p_level = 'zone' THEN
    SELECT COALESCE(array_agg(value ORDER BY first_id), ARRAY[]::text[])
    INTO result
    FROM (
      SELECT zone AS value, MIN(id) AS first_id
      FROM public.plot_dropdown_mapping
      WHERE region = p_region
      GROUP BY zone
    ) options;

  ELSIF p_level = 'ward' THEN
    SELECT COALESCE(array_agg(value ORDER BY first_id), ARRAY[]::text[])
    INTO result
    FROM (
      SELECT ward AS value, MIN(id) AS first_id
      FROM public.plot_dropdown_mapping
      WHERE region = p_region
        AND zone = p_zone
      GROUP BY ward
    ) options;

  ELSIF p_level = 'village' THEN
    SELECT COALESCE(array_agg(value ORDER BY first_id), ARRAY[]::text[])
    INTO result
    FROM (
      SELECT village_name AS value, MIN(id) AS first_id
      FROM public.plot_dropdown_mapping
      WHERE ward = p_ward
        AND (
          (p_plot_belongs_to = 'F.P.No' AND plot_belongs_to = 'F.P.No')
          OR (COALESCE(p_plot_belongs_to, '') <> 'F.P.No' AND plot_belongs_to <> 'F.P.No')
        )
      GROUP BY village_name
    ) options;

  ELSIF p_level = 'survey' THEN
    SELECT COALESCE(array_agg(survey_number ORDER BY id), ARRAY[]::text[])
    INTO result
    FROM public.plot_dropdown_mapping
    WHERE ward = p_ward
      AND village_name = p_village_name
      AND survey_number IS NOT NULL
      AND btrim(survey_number) <> ''
      AND (
        (p_plot_belongs_to = 'F.P.No' AND plot_belongs_to = 'F.P.No')
        OR (COALESCE(p_plot_belongs_to, '') <> 'F.P.No' AND plot_belongs_to <> 'F.P.No')
      );

  ELSE
    result := ARRAY[]::text[];
  END IF;

  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_plot_dropdown_options(text, text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_plot_dropdown_options(text, text, text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_plot_dropdown_options(text, text, text, text, text, text) TO service_role;
