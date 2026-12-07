/** Playback-time helpers for the karaoke player (runs every animation frame). */
import type { ClipLine } from './srt';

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

export const formatMs = (ms: number) => {
    const total = Math.floor(ms / 1000);
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
};
