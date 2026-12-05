-- Up to 3 pictures per screen for a banner. The first stays in image_path / mobile_image_path / tablet_image_path; the
-- second and third are kept here, in order. Needs 20261205100000_banner_small_screens.sql first. Safe to run twice.
alter table public.dashboard_banners add column if not exists more_image_paths text[] not null default '{}' check (cardinality(more_image_paths) <= 2);
alter table public.dashboard_banners add column if not exists more_mobile_image_paths text[] not null default '{}' check (cardinality(more_mobile_image_paths) <= 2);
alter table public.dashboard_banners add column if not exists more_tablet_image_paths text[] not null default '{}' check (cardinality(more_tablet_image_paths) <= 2);

notify pgrst, 'reload schema';
