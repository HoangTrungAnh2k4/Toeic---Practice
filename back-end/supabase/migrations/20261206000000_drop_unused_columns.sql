-- Drop leftovers of removed features: nothing writes these columns and the app no longer reads them.
-- * score_levels: levels live in front-end/lib/domain/score-levels.ts; this copy was never read.
-- * exams.is_verified: no review flow ever set it, so every exam showed "Chưa thẩm định".
-- * exam_parts.context_media_path, responses.strengths, responses.audio_path, annotations.at_sec: never written
--   (Speaking audio is not stored and Speaking scoring writes no annotations).

-- duplicate_exam copies context_media_path: redefine it before the column goes.
create or replace function public.duplicate_exam(source_exam_id uuid)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  new_exam_id uuid;
  new_part_id uuid;
  source_part record;
begin
  -- RLS would silently insert nothing for non-admins; fail loudly instead.
  if not (select private.is_admin()) then
    raise exception 'only admins can duplicate exams' using errcode = '42501';
  end if;

  -- 140 + suffix keeps the title within the 150 characters the exam form allows.
  insert into public.exams (skill, code, title, source, created_by)
  select e.skill, '', left(e.title, 140) || ' (bản sao)', e.source, (select auth.uid())
  from public.exams e
  where e.id = source_exam_id
  returning id into new_exam_id;
  if new_exam_id is null then
    raise exception 'exam not found' using errcode = 'P0002';
  end if;

  for source_part in
    select ep.id, ep.part_template_id, ep.description, ep.context
    from public.exam_parts ep
    where ep.exam_id = source_exam_id
  loop
    insert into public.exam_parts (exam_id, part_template_id, description, context)
    values (new_exam_id, source_part.part_template_id, source_part.description, source_part.context)
    returning id into new_part_id;

    insert into public.questions (exam_part_id, number, prompt, stimulus, image_path, image_alt, audio_path, keywords, sample_answer)
    select new_part_id, q.number, q.prompt, q.stimulus, q.image_path, q.image_alt, q.audio_path, q.keywords, q.sample_answer
    from public.questions q
    where q.exam_part_id = source_part.id;
  end loop;

  return new_exam_id;
end;
$$;

drop table public.score_levels;

alter table public.exams drop column is_verified;
alter table public.exam_parts drop column context_media_path;
alter table public.responses
  drop column strengths,
  drop column audio_path;
alter table public.annotations drop column at_sec;
