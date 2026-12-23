-- Owner's Plot Area Affidavit is printed on stamp paper.
-- HTML uses .stamp-paper-top; turn off letterhead chrome.

UPDATE public.application_documents
SET show_letterhead = false
WHERE slug = 'owner_plot_area_affidavit';
