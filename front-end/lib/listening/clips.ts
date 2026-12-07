import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/database.types';
import { supabase } from '@/lib/supabase';
import { type ClipLine, toClipLines } from './srt';

/**
 * Clips for listening practice. Runs on server and client: without a session RLS returns only published clips,
 * an admin's browser session sees drafts too. Server pages that need the session pass `createServerSupabase()`.
 */

export interface ClipSummary {
    id: string;
    title: string;
    category: string;
    youtube_id: string;
    published: boolean;
    updated_at: string;
}

export interface Clip extends ClipSummary {
    lines: ClipLine[];
}

export interface ClipInput {
    title: string;
    category: string;
    youtube_id: string;
    published: boolean;
    lines: ClipLine[];
}

type Db = SupabaseClient<Database>;

const SUMMARY = 'id, title, category, youtube_id, published, updated_at';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// shortcut: no pagination, newest 200 only; add paging once the library grows past that
export async function listClips(publishedOnly: boolean, db: Db = supabase): Promise<ClipSummary[]> {
    let query = db.from('clips').select(SUMMARY).order('created_at', { ascending: false }).limit(200);
    if (publishedOnly) query = query.eq('published', true);
    const { data, error } = await query;
    if (error) throw error;
    return data;
}

/** Category names, oldest first (admin-managed order of creation). */
export async function listCategories(db: Db = supabase): Promise<string[]> {
    const { data, error } = await db.from('clip_categories').select('name').order('created_at');
    if (error) throw error;
    return data.map((row) => row.name);
}

/** `null` when the id is malformed, missing, or hidden by RLS (draft for non-admins). */
export async function getClip(id: string, db: Db = supabase): Promise<Clip | null> {
    if (!UUID.test(id)) return null;
    const { data, error } = await db.from('clips').select(`${SUMMARY}, lines`).eq('id', id).maybeSingle();
    if (error) throw error;
    return data && { ...data, lines: toClipLines(data.lines) };
}

/** Insert when `id` is null, else update. Returns the clip id. */
export async function saveClip(id: string | null, input: ClipInput): Promise<string> {
    const lines = input.lines.map(({ s, e, text, vi }) => (vi ? { s, e, text, vi } : { s, e, text }));
    const row = { ...input, lines };
    const { data, error } = id
        ? await supabase.from('clips').update(row).eq('id', id).select('id').single()
        : await supabase.from('clips').insert(row).select('id').single();
    if (error) throw error;
    return data.id;
}

export async function setClipPublished(id: string, published: boolean): Promise<void> {
    const { data, error } = await supabase.from('clips').update({ published }).eq('id', id).select('id');
    if (error) throw error;
    // RLS hides a forbidden row instead of erroring: zero rows means nothing changed
    if (data.length === 0) throw new Error('clip not updated');
}

export async function deleteClip(id: string): Promise<void> {
    const { data, error } = await supabase.from('clips').delete().eq('id', id).select('id');
    if (error) throw error;
    if (data.length === 0) throw new Error('clip not deleted');
}

export type CategoryError = 'duplicate' | 'in_use' | 'missing' | 'failed';

/** Throws a `CategoryError` message so the UI can say why. */
export async function createCategory(name: string): Promise<void> {
    const { error } = await supabase.from('clip_categories').insert({ name });
    if (error) throw new Error(error.code === '23505' ? 'duplicate' : 'failed');
}

export async function deleteCategory(name: string): Promise<void> {
    const { data, error } = await supabase.from('clip_categories').delete().eq('name', name).select('name');
    // 23503: FK `on delete restrict`, clips still use it
    if (error) throw new Error(error.code === '23503' ? 'in_use' : 'failed');
    // 0 rows: already deleted elsewhere, or RLS hid it (session no longer admin)
    if (data.length === 0) throw new Error('missing');
}

export const clipThumbnail = (youtubeId: string) => `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`;
