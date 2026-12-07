-- Block look-alike duplicates: 'phim' vs 'Phim', and Vietnamese typed as decomposed (NFD) vs precomposed (NFC) Unicode.
alter table public.clip_categories add constraint clip_categories_name_nfc check (name is nfc normalized);
create unique index clip_categories_name_lower_key on public.clip_categories (lower(name));
