-- Optional smaller-screen pictures of a banner: phone (1080 x 540) and tablet (1536 x 512). Same private "banners" bucket.
-- Safe to run twice.
alter table public.dashboard_banners add column if not exists mobile_image_path text;
alter table public.dashboard_banners add column if not exists tablet_image_path text;

notify pgrst, 'reload schema';
