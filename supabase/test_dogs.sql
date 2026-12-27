-- WHAT: three made-up dogs, checked in to the first three kennels of the first facility with a layout. Not a migration.
-- WHY: Dean asked for test profiles to try the kennel cards. Last name "Test" marks them. No real dog or owner.
-- SOURCE: Dean's request, Dec 27 2026. Photos: PyTorch project sample images (github.com/pytorch/vision, github.com/pytorch/hub), cropped.
-- REMOVE: delete from public.stays where dog_id in (select dog_id from public.dogs where last_name = 'Test' and photo_path like 'images/test-dogs/%');
--         delete from public.dogs where last_name = 'Test' and photo_path like 'images/test-dogs/%';
with t (n, first_name, dob, photo, medicine, feeding, days_ago, stays_for, arrived, items) as (values
  (1, 'Biscuit', date '2021-04-12', 'images/test-dogs/biscuit.jpg', false, 2, 1, 4, time '08:42', array['Blue leash', 'Squeaky duck']),
  (2, 'Cloud',   date '2017-09-30', 'images/test-dogs/cloud.jpg',   true,  3, 2, 7, time '10:15', array['Bed', 'Own food', 'Medicine bag']),
  (3, 'Ranger',  date '2023-01-08', 'images/test-dogs/ranger.jpg',  false, 4, 0, 2, time '07:05', array['Harness'])
), k as (
  select item_id, row_number() over (order by nullif(regexp_replace(label, '\D', '', 'g'), '')::numeric nulls last, label) as n
  from public.layout_items
  where kind not in ('yard', 'hallway') and site_id = (select min(site_id) from public.facility_layouts)
), d as (
  insert into public.dogs (first_name, last_name, date_of_birth, photo_path, needs_medicine, feeding_id)
  select first_name, 'Test', dob, photo, medicine, feeding from t returning dog_id, first_name
), today as (select (now() at time zone 'America/Chicago')::date as d)
insert into public.stays (dog_id, kennel_id, check_in_date, check_out_date, actual_check_in, brought_items)
select d.dog_id, k.item_id, today.d - t.days_ago, today.d - t.days_ago + t.stays_for,
       ((today.d - t.days_ago) + t.arrived) at time zone 'America/Chicago', t.items
from t join d using (first_name) join k using (n) cross join today;
