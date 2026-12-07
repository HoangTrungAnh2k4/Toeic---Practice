'use client';

import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import {
    LuChevronLeft,
    LuChevronRight,
    LuEye,
    LuEyeOff,
    LuLanguages,
    LuPause,
    LuPlay,
    LuRotateCcw,
    LuTriangleAlert,
} from 'react-icons/lu';
import { SegmentedTabs } from '@/components/segmented-tabs';
import Button from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { formatMs, indexAt, pollLine } from '@/lib/listening/player';
import { type ClipLine, wordTimings } from '@/lib/listening/srt';
import { cn } from '@/lib/utils';

/** The bits of the YouTube IFrame API we use (no @types package in the project). */
interface YTPlayer {
    getCurrentTime(): number;
    seekTo(seconds: number, allowSeekAhead: boolean): void;
    playVideo(): void;
    pauseVideo(): void;
    setPlaybackRate(rate: number): void;
    unloadModule?(name: string): void; // undocumented, may vanish
    destroy(): void;
}
interface YTApi {
    Player: new (element: HTMLElement, options: object) => YTPlayer;
}
declare global {
    interface Window {
        YT?: YTApi;
        onYouTubeIframeAPIReady?: () => void;
    }
}

let apiPromise: Promise<YTApi> | null = null;

/** Load https://www.youtube.com/iframe_api once per page; a failed load can be retried by the next mount. */
function loadYouTubeApi(): Promise<YTApi> {
    apiPromise ??= new Promise<YTApi>((resolve, reject) => {
        if (window.YT?.Player) return resolve(window.YT);
        const previous = window.onYouTubeIframeAPIReady;
        window.onYouTubeIframeAPIReady = () => {
            previous?.();
            resolve(window.YT!);
        };
        const script = document.createElement('script');
        script.src = 'https://www.youtube.com/iframe_api';
        script.onerror = () => {
            apiPromise = null;
            script.remove();
            reject(new Error('YouTube IFrame API failed to load'));
        };
        document.head.append(script);
    });
    return apiPromise;
}

const SPEEDS = [
    { value: '1', label: '1x' },
    { value: '0.75', label: '0.75x' },
    { value: '0.5', label: '0.5x' },
] as const;
type Speed = (typeof SPEEDS)[number]['value'];

const AFTER_LINE = [
    { value: 'continue', label: 'Phát tiếp' },
    { value: 'pause', label: 'Dừng' },
    { value: 'loop', label: 'Lặp lại' },
] as const;
type AfterLine = (typeof AFTER_LINE)[number]['value'];

const SHORTCUTS = [
    ['Space', 'phát/dừng'],
    ['←  →', 'đổi câu'],
    ['R', 'nghe lại câu'],
    ['H', 'xem câu đang che'],
] as const;

/**
 * getCurrentTime() only refreshes when the iframe posts an update (about once a second), so karaoke and
 * end-of-line checks run on a local clock: the last known time plus elapsed wall time while playing.
 */
interface Clock {
    reported: number;
    base: number;
    at: number;
    running: boolean;
}
const clockMs = (clock: Clock, rate: number) =>
    clock.running ? clock.base + (performance.now() - clock.at) * rate : clock.base;
const setClock = (clock: Clock, ms: number) => {
    clock.base = ms;
    clock.at = performance.now();
};

const toggleClass = (on: boolean) =>
    cn(
        'inline-flex items-center gap-1.5 px-2.5 py-1.5 border rounded-lg font-semibold text-xs transition-colors cursor-pointer',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        on ? 'bg-main border-main text-white' : 'border-sub2/40 text-main hover:bg-sub1',
    );

interface ClipPlayerProps {
    youtubeId: string;
    lines: ClipLine[];
}

/**
 * YouTube clip with a karaoke caption and a line-by-line transcript: click to seek, hide text to listen first,
 * pause or loop after each line. Give it a `key` of the video id (and start) where those can change, so the player remounts cleanly.
 */
export function ClipPlayer({ youtubeId, lines }: ClipPlayerProps) {
    const hostRef = useRef<HTMLDivElement>(null);
    const transcriptRef = useRef<HTMLOListElement>(null);
    const playerRef = useRef<YTPlayer | null>(null);
    const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
    const [line, setLine] = useState(-1);
    const [word, setWord] = useState(-1);
    const [speed, setSpeed] = useState<Speed>('1');
    // Tốc độ chọn khi player chưa sẵn sàng được áp lúc onReady
    const speedRef = useRef<Speed>('1');
    const [afterLine, setAfterLine] = useState<AfterLine>('continue');
    const afterLineRef = useRef<AfterLine>('continue');
    // Listen first: Vietnamese starts hidden, English can be blurred until the learner reveals a line
    const [showVi, setShowVi] = useState(false);
    const [hideText, setHideText] = useState(false);
    const [revealed, setRevealed] = useState<ReadonlySet<number>>(() => new Set());
    const [playing, setPlaying] = useState(false);
    // After the video ends, playVideo() restarts at 0:00 and ignores `start`
    const endedRef = useRef(false);
    // Line playing on the previous frame, the line already auto-paused, and a window where getCurrentTime() may still report the pre-seek time
    const prevLineRef = useRef(-1);
    const heldLineRef = useRef(-1);
    const settleUntilRef = useRef(0);
    // Last focus came from a mouse/touch, not Tab (Chrome's :focus-visible flips on any key, so it can't tell)
    const pointerFocusRef = useRef(false);
    const clockRef = useRef<Clock>({ reported: -1, base: 0, at: 0, running: false });

    const words = useMemo(() => lines.map(wordTimings), [lines]);
    const hasVi = lines.some((item) => item.vi);
    const startSec = Math.floor((lines[0]?.s ?? 0) / 1000);

    // Read in the polling loop without restarting the player when the admin edits lines
    const wordsRef = useRef(words);
    const linesRef = useRef(lines);
    useEffect(() => {
        wordsRef.current = words;
        linesRef.current = lines;
    }, [words, lines]);

    useEffect(() => {
        let cancelled = false;
        let frame = 0;
        let ready = false;
        let player: YTPlayer | null = null;

        loadYouTubeApi().then(
            (YT) => {
                if (cancelled || !hostRef.current) return;
                // The API replaces this element with the iframe; React only owns the host
                const target = document.createElement('div');
                hostRef.current.replaceChildren(target);
                player = new YT.Player(target, {
                    videoId: youtubeId,
                    width: '100%',
                    height: '100%',
                    playerVars: {
                        start: startSec,
                        playsinline: 1,
                        controls: 0,
                        fs: 0,
                        rel: 0,
                        cc_load_policy: 0,
                        iv_load_policy: 3,
                    },
                    events: {
                        // 1 = playing, 2 = paused, 0 = ended; ignore buffering so the button doesn't flicker
                        onStateChange: ({ data }: { data: number }) => {
                            const clock = clockRef.current;
                            setClock(clock, clockMs(clock, Number(speedRef.current)));
                            clock.running = data === 1;
                            endedRef.current = data === 0;
                            if (data === 1) {
                                // YouTube auto-shows the video's own captions (cc_load_policy: 0 can't stop it), which would spoil the hidden transcript
                                player?.unloadModule?.('captions');
                                setPlaying(true);
                            }
                            else if (data === 0 || data === 2) setPlaying(false);
                        },
                        onReady: () => {
                            ready = true;
                            player?.setPlaybackRate(Number(speedRef.current));
                            setStatus('ready');
                        },
                        onError: () => setStatus('error'),
                    },
                });
                playerRef.current = player;

                // No timeupdate event in the IFrame API: poll, and only set state when the line/word changes
                const tick = () => {
                    if (ready && player) {
                        const clock = clockRef.current;
                        const reported = player.getCurrentTime() * 1000;
                        // Right after our own seek, a time update sent before the iframe handled it would look like a scrub
                        if (reported !== clock.reported && performance.now() > settleUntilRef.current) {
                            // Jump >1s from our clock = scrub on YouTube's timeline: forget the held/watched line
                            if (Math.abs(reported - clockMs(clock, Number(speedRef.current))) > 1000) {
                                heldLineRef.current = -1;
                                prevLineRef.current = -1;
                            }
                            clock.reported = reported;
                            setClock(clock, reported);
                        }
                        const all = linesRef.current;
                        const prev = prevLineRef.current;
                        const { line: current, ms, action } = pollLine(
                            all,
                            clockMs(clock, Number(speedRef.current)),
                            prev,
                            heldLineRef.current,
                            afterLineRef.current,
                            performance.now() <= settleUntilRef.current,
                        );
                        if (action) {
                            if (action === 'pause') {
                                heldLineRef.current = prev;
                                player.pauseVideo();
                                clock.running = false;
                            }
                            player.seekTo(ms / 1000, true);
                            settleUntilRef.current = performance.now() + 500;
                            setClock(clock, ms);
                        }
                        prevLineRef.current = current;
                        const lineWords = wordsRef.current[current];
                        const inLine = current >= 0 && ms < all[current].e;
                        setLine(current);
                        setWord(inLine && lineWords ? indexAt(lineWords, ms) : -1);
                    }
                    frame = requestAnimationFrame(tick);
                };
                frame = requestAnimationFrame(tick);
            },
            () => !cancelled && setStatus('error'),
        );

        return () => {
            cancelled = true;
            cancelAnimationFrame(frame);
            player?.destroy();
            playerRef.current = null;
        };
    }, [youtubeId, startSec]);

    // Keep the active line about a third from the top of the transcript box
    useEffect(() => {
        const box = transcriptRef.current;
        const element = box?.querySelector<HTMLElement>(`[data-line="${line}"]`);
        if (!box || !element) return;
        const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        box.scrollTo({ top: element.offsetTop - box.clientHeight / 3, behavior: reduce ? 'auto' : 'smooth' });
    }, [line]);

    /** `index`: the line being played from, so an overlapping earlier line doesn't keep the highlight. */
    const seek = (ms: number, index = -1) => {
        const player = playerRef.current;
        if (status !== 'ready' || !player) return;
        heldLineRef.current = -1;
        prevLineRef.current = index;
        settleUntilRef.current = performance.now() + 500;
        setClock(clockRef.current, ms);
        player.seekTo(ms / 1000, true);
        player.playVideo();
    };

    const goToLine = (index: number) => {
        const at = Math.min(Math.max(index, 0), lines.length - 1);
        if (lines[at]) seek(lines[at].s, at);
    };

    const replay = () => goToLine(Math.max(line, 0));

    const togglePlay = () => {
        if (status !== 'ready') return;
        if (playing) playerRef.current?.pauseVideo();
        else if (endedRef.current) goToLine(0);
        else playerRef.current?.playVideo();
    };

    const reveal = () => hideText && line >= 0 && setRevealed((prev) => new Set(prev).add(line));

    const changeSpeed = (value: Speed) => {
        // Re-anchor so time already played isn't re-scaled by the new rate
        setClock(clockRef.current, clockMs(clockRef.current, Number(speedRef.current)));
        setSpeed(value);
        speedRef.current = value;
        if (status === 'ready') playerRef.current?.setPlaybackRate(Number(value));
    };

    const changeAfterLine = (value: AfterLine) => {
        setAfterLine(value);
        afterLineRef.current = value;
        heldLineRef.current = -1;
    };

    // Re-registered each render so the handlers see the current line/state
    useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            const key = event.key.toLowerCase();
            // Before the early returns: Tab out of an input/combobox must still mark focus as keyboard-driven
            if (key === 'tab') pointerFocusRef.current = false;
            if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
            const target = event.target as HTMLElement;
            // Leave keys to form fields and to ARIA widgets (Radix Select/DropdownMenu/Tabs) that navigate with them
            if (
                target.closest(
                    'input, textarea, select, [contenteditable="true"], [role="option"], [role="menuitem"], [role="menu"], [role="listbox"], [role="combobox"], [role="tab"], [role="slider"]',
                )
            )
                return;
            // Space clicks a button reached with Tab; one focused by a mouse click shouldn't swallow play/pause
            if (key === ' ' && target.closest('button, a')) {
                if (!pointerFocusRef.current) return;
                target.blur();
            }
            const action = {
                ' ': togglePlay,
                arrowleft: () => goToLine(line - 1),
                arrowright: () => goToLine(line + 1),
                r: replay,
                h: reveal,
            }[key];
            // Not ready: let Space/arrows scroll the page as usual
            if (!action || status !== 'ready') return;
            event.preventDefault();
            action();
        };
        const onPointer = () => (pointerFocusRef.current = true);
        window.addEventListener('keydown', onKey);
        window.addEventListener('pointerdown', onPointer);
        return () => {
            window.removeEventListener('keydown', onKey);
            window.removeEventListener('pointerdown', onPointer);
        };
    });

    const current = lines[line];
    const isHidden = (index: number) => hideText && !revealed.has(index);
    const disabled = status !== 'ready';

    return (
        <div className="items-stretch gap-6 grid lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <div className="flex flex-col bg-main shadow-md p-2 sm:p-3 rounded-2xl min-w-0">
                <div className="relative bg-black rounded-xl aspect-video overflow-hidden">
                    {/* controls=0 hides the YouTube bar; title/logo stay (no param removes them, overlays/cropping break API policy and the first mobile tap) */}
                    <div ref={hostRef} className="absolute inset-0" />

                    {status === 'loading' && (
                        <Skeleton className="absolute inset-0 rounded-none" aria-label="Đang tải video" />
                    )}
                    {status === 'error' && (
                        <div
                            role="alert"
                            className="absolute inset-0 flex flex-col justify-center items-center gap-2 bg-main px-6 text-sub1 text-center"
                        >
                            <LuTriangleAlert className="size-6" aria-hidden="true" />
                            <p className="font-semibold text-sm">Không phát được video này</p>
                            <p className="text-xs">Video có thể đã bị gỡ hoặc chủ kênh chặn nhúng.</p>
                        </div>
                    )}
                </div>

                {/* Karaoke caption: spoken words solid, the current word in yellow, upcoming words faded */}
                <div className="flex flex-col gap-2 px-2 sm:px-4 pt-5 pb-5 min-h-36">
                    {/* Whole-line announcement (the per-word spans below would read word by word); silent while covered */}
                    <p aria-live="polite" className="sr-only">
                        {current && !isHidden(line) ? current.text : ''}
                        {current && !isHidden(line) && showVi && current.vi ? ` ${current.vi}` : ''}
                    </p>
                    <div className="flex justify-between items-center gap-3 min-h-7">
                        <span className="font-semibold tabular-nums text-sub1/75 text-xs">
                            {current ? `Câu ${line + 1}/${lines.length}` : `${lines.length} câu`}
                        </span>
                        {current && isHidden(line) && (
                            <button
                                type="button"
                                onClick={reveal}
                                aria-keyshortcuts="H"
                                className="inline-flex items-center gap-1.5 bg-white/10 hover:bg-white/20 px-2.5 py-1 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sub3 font-semibold text-white text-xs transition-colors cursor-pointer"
                            >
                                <LuEye className="size-3.5" aria-hidden="true" />
                                Xem câu này
                            </button>
                        )}
                    </div>
                    {current ? (
                        <>
                            <p
                                className={cn(
                                    'font-bold text-xl sm:text-2xl text-balance leading-snug tracking-tight',
                                    isHidden(line) && 'blur-md select-none',
                                )}
                                aria-hidden={isHidden(line) || undefined}
                            >
                                {words[line].map((token, j) => (
                                    <Fragment key={j}>
                                        <span
                                            className={cn(
                                                'transition-colors duration-150 motion-reduce:transition-none',
                                                word === -1 || j < word
                                                    ? 'text-white'
                                                    : j === word
                                                      ? 'text-sub3'
                                                      : 'text-white/40',
                                            )}
                                        >
                                            {token.w}
                                        </span>{' '}
                                    </Fragment>
                                ))}
                            </p>
                            {showVi && current.vi && (
                                <p className="font-medium text-sub1/85 text-base">{current.vi}</p>
                            )}
                        </>
                    ) : (
                        <p className="font-semibold text-sub1/75 text-lg">
                            Bấm phát để bắt đầu. Nghe trước, rồi mới nhìn chữ.
                        </p>
                    )}
                </div>

                <div className="flex flex-wrap items-center gap-x-6 gap-y-4 px-2 sm:px-4 pt-4 pb-2 border-white/10 border-t">
                    <div className="flex gap-2">
                        <Button
                            type="button"
                            variant="third"
                            size="sm"
                            className="bg-white"
                            aria-label="Câu trước"
                            aria-keyshortcuts="ArrowLeft"
                            disabled={disabled}
                            onClick={() => goToLine(line - 1)}
                        >
                            <LuChevronLeft className="size-4" aria-hidden="true" />
                        </Button>
                        <Button
                            type="button"
                            variant="third"
                            size="sm"
                            className="bg-white"
                            aria-label={playing ? 'Tạm dừng' : 'Phát'}
                            aria-keyshortcuts="Space"
                            disabled={disabled}
                            onClick={togglePlay}
                        >
                            {playing ? (
                                <LuPause className="size-4" aria-hidden="true" />
                            ) : (
                                <LuPlay className="size-4" aria-hidden="true" />
                            )}
                        </Button>
                        <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            className="gap-2"
                            aria-keyshortcuts="R"
                            disabled={disabled}
                            onClick={replay}
                        >
                            <LuRotateCcw className="size-4" aria-hidden="true" />
                            Nghe lại câu
                        </Button>
                        <Button
                            type="button"
                            variant="third"
                            size="sm"
                            className="bg-white"
                            aria-label="Câu sau"
                            aria-keyshortcuts="ArrowRight"
                            disabled={disabled}
                            onClick={() => goToLine(line + 1)}
                        >
                            <LuChevronRight className="size-4" aria-hidden="true" />
                        </Button>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
                        <div className="flex items-center gap-2">
                            <span className="font-semibold text-sub1/75 text-xs">Tốc độ</span>
                            <SegmentedTabs
                                options={SPEEDS}
                                value={speed}
                                onChange={changeSpeed}
                                ariaLabel="Tốc độ phát"
                                className="bg-white/10"
                            />
                        </div>
                        <div className="flex items-center gap-2">
                            <span className="font-semibold text-sub1/75 text-xs">Hết câu</span>
                            <SegmentedTabs
                                options={AFTER_LINE}
                                value={afterLine}
                                onChange={changeAfterLine}
                                ariaLabel="Khi hết mỗi câu"
                                className="bg-white/10"
                            />
                        </div>
                    </div>
                </div>

                <ul aria-label="Phím tắt" className="hidden md:flex flex-wrap gap-x-5 gap-y-1 px-4 pt-2 pb-1">
                    {SHORTCUTS.map(([key, label]) => (
                        <li key={key} className="flex items-center gap-1.5 text-sub1/75 text-xs">
                            <kbd className="px-1.5 py-0.5 border border-white/20 rounded font-mono text-[0.6875rem] text-white whitespace-pre">
                                {key}
                            </kbd>
                            {label}
                        </li>
                    ))}
                </ul>
            </div>

            <section
                aria-labelledby="transcript-title"
                className="flex flex-col bg-card shadow-sm border border-sub2/30 rounded-xl min-w-0 overflow-hidden"
            >
                <header className="flex flex-wrap justify-between items-center gap-3 px-4 py-3 border-sub2/30 border-b">
                    <h2 id="transcript-title" className="font-semibold text-main text-base">
                        Lời thoại
                    </h2>
                    <div className="flex gap-2">
                        <button
                            type="button"
                            aria-pressed={hideText}
                            onClick={() => {
                                // Covering again starts fresh: earlier reveals shouldn't leak into the new pass
                                setHideText((value) => !value);
                                setRevealed(new Set());
                            }}
                            className={toggleClass(hideText)}
                        >
                            <LuEyeOff className="size-3.5" aria-hidden="true" />
                            Che lời thoại
                        </button>
                        {hasVi && (
                            <button
                                type="button"
                                aria-pressed={showVi}
                                onClick={() => setShowVi((value) => !value)}
                                className={toggleClass(showVi)}
                            >
                                <LuLanguages className="size-3.5" aria-hidden="true" />
                                Sub Việt
                            </button>
                        )}
                    </div>
                </header>
                {/* lg: list fills the column height set by the player; smaller screens cap it instead */}
                <div className="relative flex-1 min-h-72">
                    <ol
                        ref={transcriptRef}
                        className="lg:absolute lg:inset-0 divide-y divide-sub2/15 max-h-[60vh] lg:max-h-none overflow-y-auto overscroll-contain"
                    >
                        {lines.map((item, i) => {
                            const active = i === line;
                            const hidden = isHidden(i);
                            return (
                                <li key={`${item.s}-${i}`}>
                                    <button
                                        type="button"
                                        data-line={i}
                                        aria-current={active ? 'true' : undefined}
                                        aria-label={hidden ? `Câu ${i + 1}, ${formatMs(item.s)}, đang che` : undefined}
                                        title="Bấm để nghe từ chỗ này"
                                        onClick={(event) => {
                                            const ms = (event.target as HTMLElement).dataset.ms;
                                            seek(ms ? Number(ms) : item.s, i);
                                        }}
                                        className={cn(
                                            'grid grid-cols-[2.75rem_1fr] gap-3 px-4 py-2.5 border-l-4 w-full text-left transition-colors cursor-pointer',
                                            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
                                            active ? 'bg-sub1 border-sub3' : 'border-transparent hover:bg-canvas',
                                        )}
                                    >
                                        <span className="pt-0.5 font-mono tabular-nums text-subText text-xs">
                                            {formatMs(item.s)}
                                        </span>
                                        <span className="flex flex-col gap-0.5 min-w-0">
                                            <span
                                                className={cn(
                                                    'font-semibold text-base leading-relaxed',
                                                    i <= line ? 'text-main' : 'text-subText',
                                                    hidden && 'blur-sm select-none',
                                                )}
                                            >
                                                {words[i].map((token, j) => (
                                                    <Fragment key={j}>
                                                        <span
                                                            data-ms={token.s}
                                                            className={cn(
                                                                'rounded-sm',
                                                                active && j === word && 'bg-sub3 text-main',
                                                            )}
                                                        >
                                                            {token.w}
                                                        </span>{' '}
                                                    </Fragment>
                                                ))}
                                            </span>
                                            {showVi && item.vi && (
                                                <span className="font-medium text-subText text-sm">{item.vi}</span>
                                            )}
                                        </span>
                                    </button>
                                </li>
                            );
                        })}
                    </ol>
                </div>
            </section>
        </div>
    );
}
