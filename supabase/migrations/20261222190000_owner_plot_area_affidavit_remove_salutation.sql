-- Owner's Plot Area Affidavit no longer prints the salutation.

DELETE FROM public.application_document_placeholders adp
USING public.application_documents d
WHERE adp.document_id = d.id
  AND d.slug = 'owner_plot_area_affidavit'
  AND adp.placeholder_id = 'salutation';
