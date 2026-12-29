-- Undertaking 1A Previous NOC choices: radio labels for Letter fields.

UPDATE public.placeholders
SET label = 'Previous NOC option',
    updated_at = now()
WHERE id = 'nocas_a1_previous';

UPDATE public.placeholders
SET label = 'Plot / building status',
    updated_at = now()
WHERE id = 'nocas_a1_sub';
