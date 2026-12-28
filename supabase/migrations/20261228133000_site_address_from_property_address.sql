-- {{SITE_ADDRESS}} prints Project Details → Basic Details → Property Address.

UPDATE public.placeholders
SET
  source_table = 'projects',
  source_column = 'project_info->>propertyAddress',
  updated_at = now()
WHERE id = 'site_address';
