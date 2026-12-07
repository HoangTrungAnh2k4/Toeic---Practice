/** One subtitle line of a clip, as stored in `clips.lines` (ms from the start of the YouTube video). */
export interface ClipLine {
    s: number;
    e: number;
    text: string;
    vi?: string;
}

export interface WordTiming {
    w: string;
    s: number;
    e: number;
}

// Hours are optional: WebVTT (e.g. YouTube exports) writes `00:01.000` for cues under an hour
const TIME = /(?:(\d{1,2}):)?(\d{2}):(\d{2})[,.](\d{1,3})\s*-->\s*(?:(\d{1,2}):)?(\d{2}):(\d{2})[,.](\d{1,3})/;

const toMs = (h: string | undefined, m: string, s: string, ms: string) =>
    ((Number(h ?? 0) * 60 + Number(m)) * 60 + Number(s)) * 1000 + Number(ms.padEnd(3, '0'));

/** Word-level timestamps (`<00:00:01.230>`) only appear in YouTube auto-generated captions. */
const ROLLING = /<\d{2}:\d{2}:\d{2}\.\d{3}>/;

/**
 * Parse SRT (or WebVTT cues): skips cues without text and stray blocks, strips `<i>`/`{\an8}` tags, sorts by start.
 * A cue's text runs from its time line to the first empty row.
 */
export function parseSrt(input: string): ClipLine[] {
    const rows = input.replace(/^﻿/, '').split(/\r?\n/);
    // YouTube auto captions roll: a lone-space row opens each new paragraph, every other cue repeats the
    // previous line as its first row, and ~10ms cues flash in between. Keep only each cue's new line.
    const rolling = ROLLING.test(input);
    const lines: ClipLine[] = [];
    rows.forEach((row, at) => {
        const time = row.match(TIME);
        if (!time) return;
        const text: string[] = [];
        for (let i = at + 1; i < rows.length && !TIME.test(rows[i]); i++) {
            if (rows[i].trim()) text.push(rows[i]);
            else if (text.length || !rolling) break;
        }
        const [, h1, m1, s1, ms1, h2, m2, s2, ms2] = time;
        const s = toMs(h1, m1, s1, ms1);
        const e = toMs(h2, m2, s2, ms2);
        if (rolling && e - s < 50) return;
        const clean = (rolling ? text.slice(-1) : text)
            .join(' ')
            .replace(/<[^>]*>|\{[^}]*\}/g, '')
            .replace(/\s+/g, ' ')
            .trim();
        if (clean && e > s) lines.push({ s, e, text: clean });
    });
    return lines.sort((a, b) => a.s - b.s);
}

/**
 * Give each English line the Vietnamese line it overlaps most in time.
 * shortcut: a VI line spanning two EN lines is repeated on both; fix by hand in the editor if it reads badly.
 */
export function attachVi(lines: ClipLine[], vi: ClipLine[]): ClipLine[] {
    return lines.map((line) => {
        let best: ClipLine | undefined;
        let bestOverlap = 0;
        for (const cue of vi) {
            const overlap = Math.min(line.e, cue.e) - Math.max(line.s, cue.s);
            if (overlap > bestOverlap) [best, bestOverlap] = [cue, overlap];
        }
        return { ...line, vi: best?.text ?? line.vi };
    });
}

/**
 * Split a line's time across its words by length.
 * shortcut: estimates drift ~100–300ms on lines with long pauses; switch to stored Whisper word timestamps if users complain.
 */
export function wordTimings({ s, e, text }: ClipLine): WordTiming[] {
    const words = text.split(/\s+/).filter(Boolean);
    const total = words.reduce((sum, word) => sum + word.length + 1, 0);
    let t = s;
    return words.map((w) => {
        const start = t;
        t += ((e - s) * (w.length + 1)) / total;
        return { w, s: Math.round(start), e: Math.round(t) };
    });
}

/** Most English words per line: longer lines are too much to catch by ear in one go. */
export const MAX_WORDS = 12;

const countWords = (text: string) => text.split(/\s+/).filter(Boolean).length;
const SENTENCE_END = /[.?!…]["”']?$/;
// "Mr. Chew" must not end a sentence
const ABBR = /\b(?:Mr|Mrs|Ms|Dr|St|U\.S)\.$/;

function sentences(text: string): string[] {
    const out: string[] = [];
    for (const part of text.trim().split(/(?<=[.?!…]["”]?)\s+/)) {
        const last = out.at(-1);
        if (last && ABBR.test(last)) out[out.length - 1] = `${last} ${part}`;
        else if (part) out.push(part);
    }
    return out;
}

/** Cut a long sentence at commas/semicolons/colons, grouping clauses up to `max` words; VI is cut at the same clauses. */
function shorten(text: string, vi: string | undefined, max: number): { text: string; vi?: string }[] {
    if (countWords(text) <= max) return [{ text, vi }];
    const clauses = (value: string) => value.trim().split(/(?<=[,;:])\s+/).filter(Boolean);
    const en = clauses(text);
    const viClauses = vi === undefined ? undefined : clauses(vi);
    // VI clauses that don't pair 1-1 can't be cut safely: keep the long line, fix by hand in the editor
    if (viClauses && viClauses.length !== en.length) return [{ text, vi }];
    const out: { text: string; vi?: string }[] = [];
    let from = 0;
    for (let i = 1; i <= en.length; i++) {
        if (i < en.length && countWords(en.slice(from, i + 1).join(' ')) <= max) continue;
        out.push({ text: en.slice(from, i).join(' '), vi: viClauses?.slice(from, i).join(' ') });
        from = i;
    }
    // Same clause count can still pair the wrong halves; a piece far off the sentence's VI/EN length ratio gives it away
    const ratio = (piece: { text: string; vi?: string }) => (piece.vi ?? '').length / piece.text.length;
    const whole = ratio({ text, vi });
    if (vi !== undefined && out.some((piece) => ratio(piece) > whole * 2 || ratio(piece) < whole / 2)) return [{ text, vi }];
    return out;
}

/** Re-cut a run of lines into sentences (then clauses); null if EN and VI sentences don't pair 1-1. */
function cutRun(run: ClipLine[], max: number): ClipLine[] | null {
    const hasVi = run.some((line) => line.vi);
    const en = sentences(run.map((line) => line.text).join(' '));
    const vi = hasVi ? sentences(run.map((line) => line.vi ?? '').join(' ')) : undefined;
    if (vi && vi.length !== en.length) return null;
    const pieces = en.flatMap((text, k) => shorten(text, vi?.[k], max));
    const words = run.flatMap(wordTimings);
    let at = 0;
    let prevE = run[0].s;
    return pieces.map((piece, k) => {
        const n = countWords(piece.text);
        // Overlapping cues give non-monotonic word times: keep pieces in order and non-empty
        const s = Math.max(k === 0 ? run[0].s : words[at].s, prevE);
        at += n;
        const e = Math.max(k === pieces.length - 1 ? run[run.length - 1].e : words[at - 1].e, s + 1);
        prevE = e;
        return piece.vi === undefined ? { s, e, text: piece.text } : { s, e, text: piece.text, vi: piece.vi };
    });
}

/**
 * Re-cut subtitle lines into short ones: merges cues broken mid-sentence, splits at sentence ends,
 * then cuts sentences over `max` words at commas. Times are split by length (like `wordTimings`).
 * shortcut: lines whose EN/VI sentences or clauses don't pair 1-1 stay long; `countLong` reports them for hand edits.
 */
export function splitLines(lines: ClipLine[], max = MAX_WORDS): ClipLine[] {
    const out: ClipLine[] = [];
    let run: ClipLine[] = [];
    let words = 0;
    lines.forEach((line, i) => {
        run.push(line);
        words += countWords(line.text);
        // Unpunctuated subs (YouTube auto captions) never end a sentence: cap the run so it can't swallow the clip
        if (!SENTENCE_END.test(line.text.trim()) && i < lines.length - 1 && words < max * 3) return;
        out.push(...(cutRun(run, max) ?? run.flatMap((one) => cutRun([one], max) ?? [one])));
        run = [];
        words = 0;
    });
    return out;
}

export const countLong = (lines: ClipLine[], max = MAX_WORDS) =>
    lines.filter((line) => countWords(line.text) > max).length;

/** Index of the last item that started at or before `ms` (items sorted by `s`), or -1. */
export function indexAt(items: { s: number }[], ms: number): number {
    let lo = 0;
    let hi = items.length - 1;
    let found = -1;
    while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (items[mid].s <= ms) [found, lo] = [mid, mid + 1];
        else hi = mid - 1;
    }
    return found;
}

export interface PollResult {
    /** Line to show now (-1 before the first). */
    line: number;
    /** Playback time after the action: the loop start, or just inside the paused line's end. */
    ms: number;
    /** What the player must do: the previous line just ended in `pause`/`loop` mode. */
    action: 'pause' | 'loop' | null;
}

/**
 * One poll of the karaoke player. `prev`: line shown on the last poll; `held`: line already auto-paused
 * (so pressing play inside it doesn't pause again); `settling`: within our own seek, when time may still be stale.
 */
export function pollLine(
    lines: ClipLine[],
    ms: number,
    prev: number,
    held: number,
    mode: 'continue' | 'pause' | 'loop',
    settling: boolean,
): PollResult {
    const done = lines[prev];
    let action: PollResult['action'] = null;
    // Just crossed the end of last poll's line; a seek or a background tab jumps further, so it doesn't count
    if (done && mode !== 'continue' && ms >= done.e && ms - done.e < 400 && held !== prev && !settling) {
        action = mode;
        // Pause steps back inside the line so "replay" replays this one, not the next
        ms = mode === 'loop' ? done.s : done.e - 50;
    }
    let line = indexAt(lines, ms);
    // Overlapping cues: stay on the line until it ends, so its pause/loop still fires.
    // Only the next line: a cue spanning several later ones would otherwise freeze the display.
    if (done && line === prev + 1 && ms >= done.s && ms < done.e) line = prev;
    return { line, ms, action };
}

/** YouTube id from a watch/short/embed/youtu.be URL or a bare 11-char id; `null` if none. */
export function youtubeId(input: string): string | null {
    const value = input.trim();
    if (/^[A-Za-z0-9_-]{11}$/.test(value)) return value;
    return value.match(/(?:[?&]v=|youtu\.be\/|\/shorts\/|\/embed\/|\/live\/)([A-Za-z0-9_-]{11})/)?.[1] ?? null;
}

/** Parse `clips.lines` from the DB; drops malformed entries instead of crashing the player. */
export function toClipLines(value: unknown): ClipLine[] {
    if (!Array.isArray(value)) return [];
    return value.flatMap((item) =>
        item && typeof item.s === 'number' && typeof item.e === 'number' && typeof item.text === 'string'
            ? [{ s: item.s, e: item.e, text: item.text, vi: typeof item.vi === 'string' ? item.vi : undefined }]
            : [],
    );
}

export const formatMs = (ms: number) => {
    const total = Math.floor(ms / 1000);
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
};
