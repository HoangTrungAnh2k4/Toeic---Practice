-- /listening filters published clips by category, newest first
create index clips_published_category_created_at_idx on public.clips (published, category, created_at desc);
