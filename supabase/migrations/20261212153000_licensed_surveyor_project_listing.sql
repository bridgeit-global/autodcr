-- Licensed Surveyors can create projects the same way as Architects.
-- Consultant listing previously required applicants membership or architect_user_id,
-- so a surveyor stored only as projects.user_id never saw the project they created.

CREATE OR REPLACE FUNCTION public.get_projects_for_consultant(p_consultant_id uuid)
RETURNS TABLE (
  id uuid,
  title text,
  status text,
  project_info jsonb,
  save_plot_details jsonb,
  user_id uuid,
  architect_user_id uuid
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT DISTINCT
    p.id,
    p.title,
    p.status,
    p.project_info,
    p.save_plot_details,
    p.user_id,
    p.architect_user_id
  FROM public.projects p
  WHERE
    EXISTS (
      SELECT 1 FROM public.applicants a
      WHERE a.project_id = p.id
        AND a.user_id = p_consultant_id
    )
    OR p.architect_user_id = p_consultant_id
    OR p.user_id = p_consultant_id
  ORDER BY p.title;
$$;

COMMENT ON FUNCTION public.get_projects_for_consultant(uuid) IS
  'Projects where the consultant is on the roster, appointed lead professional, or project creator.';

GRANT EXECUTE ON FUNCTION public.get_projects_for_consultant(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_applications_for_consultant(
  p_consultant_id uuid,
  p_department text,
  p_project_ids text[] DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  project_id text,
  project_title text,
  permission_type text,
  created_at timestamptz,
  workflow_stage text,
  owner_signed_at timestamptz,
  architect_signed_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    a.id,
    a.project_id::text,
    a.project_title,
    a.permission_type,
    a.created_at,
    a.workflow_stage,
    a.owner_signed_at,
    a.architect_signed_at
  FROM public.applications a
  WHERE lower(trim(a.department)) = lower(trim(p_department))
    AND (
      p_project_ids IS NULL
      OR cardinality(p_project_ids) = 0
      OR a.project_id::text = ANY (p_project_ids)
    )
    AND (
      EXISTS (
        SELECT 1
        FROM public.applicants ap
        WHERE ap.project_id::text = a.project_id::text
          AND ap.user_id = p_consultant_id
      )
      OR EXISTS (
        SELECT 1
        FROM public.projects pr
        WHERE pr.id::text = a.project_id::text
          AND (
            pr.architect_user_id = p_consultant_id
            OR pr.user_id = p_consultant_id
          )
      )
    );
$$;

GRANT EXECUTE ON FUNCTION public.get_applications_for_consultant(uuid, text, text[]) TO authenticated;

DROP POLICY IF EXISTS projects_select_consultant ON public.projects;
CREATE POLICY projects_select_consultant ON public.projects
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM public.applicants a
      WHERE a.project_id::text = projects.id::text
        AND a.user_id = auth.uid()
    )
    OR projects.architect_user_id = auth.uid()
    OR projects.user_id = auth.uid()
  );

CREATE OR REPLACE FUNCTION public.get_project_by_id_for_consultant(p_project_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT (
    to_jsonb(p)
    - 'applicant_details'
  ) || jsonb_build_object(
    'applicant_details',
    COALESCE(
      public.get_applicant_details_for_project(p.id),
      '{"applicants":[]}'::jsonb
    )
  )
  FROM public.projects p
  WHERE p.id = p_project_id
    AND (
      EXISTS (
        SELECT 1
        FROM public.applicants a
        WHERE a.project_id = p.id
          AND a.user_id = auth.uid()
      )
      OR p.architect_user_id = auth.uid()
      OR p.user_id = auth.uid()
    )
  LIMIT 1;
$$;
