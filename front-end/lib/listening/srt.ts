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
