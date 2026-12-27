-- WHAT: ten more made-up dogs on file, not checked in to any kennel. Not a migration.
-- WHY: Dean asked for more test profiles to try check-in with. Last name "Test" marks them. No real dog or owner.
-- SOURCE: Dean's request, Dec 27 2026. The portraits are drawings made for this app.
-- REMOVE: the two statements at the top of test_dogs.sql remove these too.
insert into public.dogs (first_name, last_name, date_of_birth, photo_path, needs_medicine, feeding_id)
select t.first_name, 'Test', t.dob, 'images/test-dogs/' || lower(t.first_name) || '.jpg', t.medicine, t.feeding
from (values
  ('Milo', date '2022-03-08', false, 2), ('Bella', date '2019-07-22', true, 3), ('Cooper', date '2021-01-15', false, 1),
  ('Hazel', date '2024-02-27', false, 2), ('Scout', date '2018-11-05', false, 4), ('Maple', date '2023-06-18', false, 3),
  ('Otis', date '2014-09-12', true, 2), ('Juniper', date '2025-05-30', false, 3), ('Finn', date '2020-12-03', false, 2),
  ('Poppy', date '2017-04-09', true, 1)
) t (first_name, dob, medicine, feeding)
where not exists (select 1 from public.dogs d where d.first_name = t.first_name and d.last_name = 'Test');
