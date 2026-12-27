-- WHAT: fifteen made-up dogs, each checked in to its own kennel in the first facility that has a layout. Not a migration.
-- WHY: Dean asked for test profiles to try the kennel cards. Last name "Test" marks them. No real dog or owner.
-- SOURCE: Dean's requests, Dec 27 2026. Biscuit, Cloud, Ranger photos: PyTorch sample images (github.com/pytorch/vision and /hub),
--         cropped. The other twelve portraits are drawings made for this app.
-- REMOVE: delete from public.stays where dog_id in (select dog_id from public.dogs where last_name = 'Test' and photo_path like 'images/test-dogs/%');
--         delete from public.dogs where last_name = 'Test' and photo_path like 'images/test-dogs/%';
with t (n, first_name, dob, photo, medicine, feeding, days_ago, stays_for, arrived, items) as (values
  (1, 'Biscuit', date '2021-04-12', 'images/test-dogs/biscuit.jpg', false, 2, 1, 4, time '08:42', array['Blue leash', 'Squeaky duck']::text[]),
  (2, 'Cloud', date '2017-09-30', 'images/test-dogs/cloud.jpg', true, 3, 2, 7, time '10:15', array['Bed', 'Own food', 'Medicine bag']::text[]),
  (3, 'Ranger', date '2023-01-08', 'images/test-dogs/ranger.jpg', false, 4, 0, 2, time '07:05', array['Harness']::text[]),
  (5, 'Bruno', date '2020-06-21', 'images/test-dogs/bruno.jpg', false, 2, 3, 5, time '09:30', array['Blanket']::text[]),
  (8, 'Daisy', date '2019-02-14', 'images/test-dogs/daisy.jpg', true, 1, 1, 3, time '07:55', array['Medicine bag', 'Collar']::text[]),
  (11, 'Gizmo', date '2024-05-03', 'images/test-dogs/gizmo.jpg', false, 3, 0, 1, time '08:10', array[]::text[]),
  (15, 'Luna', date '2022-11-19', 'images/test-dogs/luna.jpg', false, 2, 2, 6, time '16:40', array['Own food', 'Plush fox']::text[]),
  (19, 'Moose', date '2018-08-08', 'images/test-dogs/moose.jpg', true, 2, 4, 2, time '11:20', array['Bed', 'Joint chews']::text[]),
  (21, 'Nala', date '2021-12-01', 'images/test-dogs/nala.jpg', false, 1, 1, 7, time '12:05', array['Bed']::text[]),
  (24, 'Olive', date '2016-03-27', 'images/test-dogs/olive.jpg', true, 3, 3, 10, time '08:00', array['Blanket', 'Own food', 'Medicine bag']::text[]),
  (28, 'Pepper', date '2025-04-15', 'images/test-dogs/pepper.jpg', false, 3, 0, 1, time '09:05', array['Leash']::text[]),
  (31, 'Rosie', date '2020-10-10', 'images/test-dogs/rosie.jpg', false, 4, 2, 4, time '14:25', array['Tennis ball']::text[]),
  (34, 'Tank', date '2015-07-04', 'images/test-dogs/tank.jpg', true, 2, 5, 9, time '07:30', array['Bed', 'Medicine bag']::text[]),
  (37, 'Waffles', date '2023-09-09', 'images/test-dogs/waffles.jpg', false, 1, 1, 2, time '17:15', array['Rope toy']::text[]),
  (40, 'Ziggy', date '2022-01-22', 'images/test-dogs/ziggy.jpg', false, 4, 0, 3, time '06:50', array['Harness', 'Treats']::text[])
), k as (
  select item_id, label from public.layout_items
  where kind not in ('yard', 'hallway') and site_id = (select min(site_id) from public.facility_layouts)
), d as (
  insert into public.dogs (first_name, last_name, date_of_birth, photo_path, needs_medicine, feeding_id)
  select first_name, 'Test', dob, photo, medicine, feeding from t returning dog_id, first_name
), today as (select (now() at time zone 'America/Chicago')::date as d)
insert into public.stays (dog_id, kennel_id, check_in_date, check_out_date, actual_check_in, brought_items)
select d.dog_id, k.item_id, today.d - t.days_ago, today.d - t.days_ago + t.stays_for,
       ((today.d - t.days_ago) + t.arrived) at time zone 'America/Chicago', t.items
from t join d using (first_name) join k on k.label = t.n::text cross join today;
