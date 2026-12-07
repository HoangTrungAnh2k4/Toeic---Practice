-- clips.category: groups clips on /listening. Keep the set in sync with CLIP_CATEGORIES (front-end/lib/listening/clips.ts).
alter table public.clips
  add column category text not null default 'movie'
  check (category in ('movie', 'cartoon', 'news'));
