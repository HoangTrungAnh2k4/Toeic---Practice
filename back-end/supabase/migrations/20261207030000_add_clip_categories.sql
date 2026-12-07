-- ---------------------------------------------------------------------------
-- clip_categories: admin-managed list replacing the hard-coded clips.category check.
-- The name is the key: clips reference it directly, renames cascade, a category still in use cannot be deleted.
-- ---------------------------------------------------------------------------

create table public.clip_categories (
  name text primary key check (char_length(name) between 1 and 50 and name = btrim(name)),
  created_at timestamptz not null default now()
);

alter table public.clip_categories enable row level security;

-- Category names are public labels shown on /listening
create policy "Anyone can read clip categories"
  on public.clip_categories for select to anon, authenticated
  using (true);

create policy "Admins can insert clip categories"
  on public.clip_categories for insert to authenticated
  with check ((select private.is_admin()));

create policy "Admins can delete clip categories"
  on public.clip_categories for delete to authenticated
  using ((select private.is_admin()));

insert into public.clip_categories (name, created_at) values
  ('Phim', now()),
  ('Hoạt hình', now() + interval '1 second'),
  ('Tin tức & sự kiện', now() + interval '2 seconds');

alter table public.clips drop constraint clips_category_check;
alter table public.clips alter column category drop default;

update public.clips set category = case category
  when 'movie' then 'Phim'
  when 'cartoon' then 'Hoạt hình'
  when 'news' then 'Tin tức & sự kiện'
end;

alter table public.clips
  add constraint clips_category_fkey foreign key (category)
  references public.clip_categories (name) on update cascade on delete restrict;

-- Leading `category` also covers the FK check on category delete
drop index public.clips_published_category_created_at_idx;
create index clips_category_published_created_at_idx on public.clips (category, published, created_at desc);
