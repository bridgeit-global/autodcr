-- Add "BP Special Cell" to the Save Plot Region dropdown.
-- BP Special Cell shows all seven zones and every ward in the selected zone.
-- Options are read from the existing plot_dropdown_mapping rows.
-- The mapping rows are not copied, so survey numbers are not repeated.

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
  is_special_cell boolean := lower(btrim(COALESCE(p_region, ''))) = 'bp special cell';
BEGIN
  IF p_level = 'region' THEN
    SELECT COALESCE(array_agg(value ORDER BY first_id), ARRAY[]::text[])
    INTO result
    FROM (
      SELECT region AS value, MIN(id) AS first_id
      FROM public.plot_dropdown_mapping
      GROUP BY region
    ) options;

    IF NOT ('BP Special Cell' = ANY (result)) THEN
      result := result || ARRAY['BP Special Cell'];
    END IF;

  ELSIF p_level = 'zone' THEN
    SELECT COALESCE(
      array_agg(
        value
        ORDER BY
          CASE
            WHEN is_special_cell THEN array_position(
              ARRAY['Zone I', 'Zone II', 'Zone III', 'Zone IV', 'Zone V', 'Zone VI', 'Zone VII'],
              value
            )
            ELSE NULL
          END,
          first_id
      ),
      ARRAY[]::text[]
    )
    INTO result
    FROM (
      SELECT zone AS value, MIN(id) AS first_id
      FROM public.plot_dropdown_mapping
      WHERE is_special_cell OR region = p_region
      GROUP BY zone
    ) options;

  ELSIF p_level = 'ward' THEN
    SELECT COALESCE(array_agg(value ORDER BY first_id), ARRAY[]::text[])
    INTO result
    FROM (
      SELECT ward AS value, MIN(id) AS first_id
      FROM public.plot_dropdown_mapping
      WHERE zone = p_zone
        AND (is_special_cell OR region = p_region)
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
