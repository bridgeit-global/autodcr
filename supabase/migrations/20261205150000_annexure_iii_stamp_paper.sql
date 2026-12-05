-- Annexure III is stamp-paper indemnity (Word blank top), not letterheaded.
-- HTML uses .stamp-paper-top; turn off letterhead chrome.

UPDATE public.application_documents
SET show_letterhead = false,
    updated_at = now()
WHERE slug = 'annexure_iii';
