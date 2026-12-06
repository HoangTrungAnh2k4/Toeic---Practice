-- ---------------------------------------------------------------------------
-- clips: movie/cartoon clips for karaoke-style listening practice.
-- Video stays on YouTube (embedded); we only store the id and the timed transcript.
-- lines: [{ "s": start_ms, "e": end_ms, "text": "English line", "vi": "Vietnamese line" }]
-- ---------------------------------------------------------------------------

create table public.clips (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 200),
  youtube_id text not null check (youtube_id ~ '^[A-Za-z0-9_-]{11}$'),
  lines jsonb not null check (jsonb_typeof(lines) = 'array' and jsonb_array_length(lines) between 1 and 2000),
  published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index clips_published_created_at_idx on public.clips (published, created_at desc);

create trigger clips_set_updated_at
  before update on public.clips
  for each row execute function public.set_updated_at();

alter table public.clips enable row level security;

create policy "Anon can read published clips"
  on public.clips for select to anon
  using (published);

create policy "Users can read published clips, admins all"
  on public.clips for select to authenticated
  using (published or (select private.is_admin()));

create policy "Admins can insert clips"
  on public.clips for insert to authenticated
  with check ((select private.is_admin()));

create policy "Admins can update clips"
  on public.clips for update to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

create policy "Admins can delete clips"
  on public.clips for delete to authenticated
  using ((select private.is_admin()));
