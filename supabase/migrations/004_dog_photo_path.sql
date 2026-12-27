-- WHAT: optional photo for each dog. Stores the file path of the image, not the image itself.
-- WHY: Dean asked for an image option on the dog record.
-- SOURCE: Dean's request, Dec 25 2026.
-- Rollback: alter table public.dogs drop column photo_path;

alter table public.dogs add column photo_path text;
