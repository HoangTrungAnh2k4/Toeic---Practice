'use client';

import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { LuChevronLeft, LuChevronRight, LuLanguages, LuRotateCcw, LuTriangleAlert } from 'react-icons/lu';
import { SegmentedTabs } from '@/components/segmented-tabs';
import Button from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { type ClipLine, indexAt, wordTimings } from '@/lib/listening/srt';
import { cn } from '@/lib/utils';

/** The bits of the YouTube IFrame API we use (no @types package in the project). */
interface YTPlayer {
    getCurrentTime(): number;
    seekTo(seconds: number, allowSeekAhead: boolean): void;
    playVideo(): void;
    setPlaybackRate(rate: number): void;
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

interface ClipPlayerProps {
    youtubeId: string;
    lines: ClipLine[];
}

/**
 * YouTube clip with a karaoke transcript: current line highlighted, current word underlined, click to seek.
 * Give it a `key` of the video id (and start) where those can change, so the player remounts cleanly.
 */
export function ClipPlayer({ youtubeId, lines }: ClipPlayerProps) {
    const hostRef = useRef<HTMLDivElement>(null);
    const transcriptRef = useRef<HTMLDivElement>(null);
    const playerRef = useRef<YTPlayer | null>(null);
    const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
    const [line, setLine] = useState(-1);
    const [word, setWord] = useState(-1);
    const [speed, setSpeed] = useState<Speed>('1');
    // Tốc độ chọn khi player chưa sẵn sàng được áp lúc onReady
    const speedRef = useRef<Speed>('1');
    const [showVi, setShowVi] = useState(true);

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
                    playerVars: { start: startSec, playsinline: 1, rel: 0, cc_load_policy: 0 },
                    events: {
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
                        const ms = player.getCurrentTime() * 1000;
                        const current = indexAt(linesRef.current, ms);
                        const lineWords = wordsRef.current[current];
                        const inLine = current >= 0 && ms < linesRef.current[current].e;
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

    const seek = (ms: number) => {
        const player = playerRef.current;
        if (status !== 'ready' || !player) return;
        player.seekTo(ms / 1000, true);
        player.playVideo();
    };

    const goToLine = (index: number) => {
        const target = lines[Math.min(Math.max(index, 0), lines.length - 1)];
        if (target) seek(target.s);
    };

    const changeSpeed = (value: Speed) => {
        setSpeed(value);
        speedRef.current = value;
        if (status === 'ready') playerRef.current?.setPlaybackRate(Number(value));
    };

    const current = lines[line];

    return (
        <div className="gap-6 grid lg:grid-cols-[3fr_2fr]">
            <div className="flex flex-col gap-4 min-w-0">
                <div className="relative bg-main shadow-sm rounded-xl aspect-video overflow-hidden">
                    <div ref={hostRef} className="size-full" />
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

                {hasVi && showVi && (
                    <p
                        aria-live="polite"
                        className="flex justify-center items-center bg-card shadow-sm px-4 py-3 border border-sub2/30 rounded-xl min-h-14 font-medium text-main text-base text-center"
                    >
                        {current?.vi ?? '…'}
                    </p>
                )}

                <div className="flex flex-wrap items-center gap-3">
                    <div className="flex gap-2">
                        <Button
                            type="button"
                            variant="third"
                            size="sm"
                            className="bg-white"
                            aria-label="Câu trước"
                            disabled={status !== 'ready'}
                            onClick={() => goToLine(line - 1)}
                        >
                            <LuChevronLeft className="size-4" aria-hidden="true" />
                        </Button>
                        <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            className="gap-2"
                            disabled={status !== 'ready'}
                            onClick={() => goToLine(Math.max(line, 0))}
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
                            disabled={status !== 'ready'}
                            onClick={() => goToLine(line + 1)}
                        >
                            <LuChevronRight className="size-4" aria-hidden="true" />
                        </Button>
                    </div>
                    <SegmentedTabs options={SPEEDS} value={speed} onChange={changeSpeed} ariaLabel="Tốc độ phát" />
                    {hasVi && (
                        <Button
                            type="button"
                            variant="third"
                            size="sm"
                            className="gap-2 bg-white"
                            aria-pressed={showVi}
                            onClick={() => setShowVi((value) => !value)}
                        >
                            <LuLanguages className="size-4" aria-hidden="true" />
                            {showVi ? 'Ẩn sub Việt' : 'Hiện sub Việt'}
                        </Button>
                    )}
                </div>
            </div>

            <section
                aria-label="Lời thoại"
                ref={transcriptRef}
                className="relative bg-card shadow-sm p-5 border border-sub2/30 rounded-xl max-h-[70vh] overflow-y-auto"
            >
                <p className="font-semibold text-lg leading-loose">
                    {lines.map((item, i) => (
                        <Fragment key={`${item.s}-${i}`}>
                            <button
                                type="button"
                                data-line={i}
                                aria-current={i === line ? 'true' : undefined}
                                title="Bấm để nghe từ chỗ này"
                                onClick={(event) => {
                                    const ms = (event.target as HTMLElement).dataset.ms;
                                    seek(ms ? Number(ms) : item.s);
                                }}
                                className={cn(
                                    'inline px-1 rounded-md text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                                    i === line ? 'bg-sub3/40 text-main' : 'text-subText hover:text-main',
                                )}
                            >
                                {words[i].map((token, j) => (
                                    <Fragment key={j}>
                                        <span
                                            data-ms={token.s}
                                            className={cn(
                                                i === line &&
                                                    j === word &&
                                                    'underline decoration-main decoration-2 underline-offset-4',
                                            )}
                                        >
                                            {token.w}
                                        </span>{' '}
                                    </Fragment>
                                ))}
                            </button>{' '}
                        </Fragment>
                    ))}
                </p>
            </section>
        </div>
    );
}
