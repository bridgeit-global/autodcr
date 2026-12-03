-- Include building_details in get_project_for_preview so {{HEIGHT_OF_BUILDING}}
-- and other building tokens resolve on application preview (RPC fallback path).

CREATE OR REPLACE FUNCTION public.get_project_for_preview(p_project_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'title', p.title,
    'architect_user_id', p.architect_user_id,
    'project_info', COALESCE(p.project_info, '{}'::jsonb),
    'save_plot_details', COALESCE(p.save_plot_details, '{}'::jsonb),
    'building_details', COALESCE(p.building_details, '{}'::jsonb),
    'applicant_details', COALESCE(
      public.get_applicant_details_for_project(p.id),
      '{"applicants":[]}'::jsonb
    ),
    'user_id', p.user_id,
    'application_urls', COALESCE(p.application_urls, '{}'::jsonb)
  )
  FROM public.projects p
  WHERE p.id::text = p_project_id::text
    AND (
      p.user_id::text = auth.uid()::text
      OR EXISTS (
        SELECT 1
        FROM public.applicants a
        WHERE a.project_id::text = p.id::text
          AND a.user_id = auth.uid()
      )
      OR p.architect_user_id = auth.uid()
    )
  LIMIT 1;
$$;

COMMENT ON FUNCTION public.get_project_for_preview(uuid) IS
  'Project JSON for application preview/PDF, including building_details for height/FSI tokens.';
