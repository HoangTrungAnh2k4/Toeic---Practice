'use client';

import { useEffect, useRef } from 'react';
import { LuLanguages, LuVolume2 } from 'react-icons/lu';
import Button from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { Kbd } from '@/components/ui/kbd';

export type Turn = {
    id: number;
    who: 'coach' | 'me';
    text: string;
    model?: string;
    feedback?: string;
    /** Coach đã trả lời xong: hiện nút Nghe lại / Dịch. */
    done?: boolean;
    vi?: string;
    showVi?: boolean;
    translating?: 'busy' | 'failed';
};

interface CoachTranscriptProps {
    turns: Turn[];
    onReplay: (turn: Turn) => void;
    onTranslate: (turn: Turn) => void;
}

const translateLabel = (turn: Turn) =>
    turn.translating === 'busy'
        ? 'Đang dịch…'
        : turn.translating === 'failed'
          ? 'Lỗi, thử lại'
          : turn.showVi
            ? 'Ẩn bản dịch'
            : 'Dịch';

export function CoachTranscript({ turns, onReplay, onTranslate }: CoachTranscriptProps) {
    const log = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (log.current) log.current.scrollTop = log.current.scrollHeight;
    }, [turns]);
    // Phím tắt chỉ áp dụng cho câu mới nhất của coach
    const latest = turns.findLast((turn) => turn.done)?.id;

    return (
        <section
            aria-label="Lịch sử hội thoại"
            className="flex flex-col bg-card border border-sub2/30 rounded-xl min-h-80 lg:min-h-0 overflow-hidden"
        >
            <h2 className="px-5 py-4 border-sub2/30 border-b font-semibold text-main">Hội thoại</h2>
            <div ref={log} className="flex flex-col flex-1 gap-5 px-5 pt-4 pb-6 overflow-y-auto">
                {!turns.length && (
                    <p className="my-auto font-medium text-subText text-sm text-center">
                        Hội thoại và nhận xét cho từng câu bạn nói sẽ hiện ở đây.
                    </p>
                )}
                {turns.map((turn) => (
                    <div key={turn.id}>
                        <div className="flex items-center gap-2 mb-1 font-semibold text-[0.6875rem] text-subText uppercase tracking-wider">
                            <i aria-hidden className={cn('rounded-full size-2', turn.who === 'me' ? 'bg-success' : 'bg-sub2')} />
                            {turn.who === 'me' ? 'Bạn' : 'Coach'}
                            {turn.model && <span className="font-normal normal-case tracking-normal">{turn.model}</span>}
                        </div>
                        <p
                            className={cn(
                                'text-main whitespace-pre-wrap',
                                turn.who === 'me' && 'rounded-lg bg-success/20 px-3 py-2',
                            )}
                        >
                            {turn.text}
                        </p>
                        {turn.showVi && <p className="mt-2 pl-3 border-sub2 border-l-[3px] text-subText">{turn.vi}</p>}
                        {turn.feedback && (
                            <div className="bg-sub3/15 mt-2 px-3 py-2 border-sub3 border-l-4 rounded-r-lg text-main text-sm whitespace-pre-wrap">
                                <b className="block mb-0.5">Nhận xét</b>
                                {turn.feedback}
                            </div>
                        )}
                        {turn.done && (
                            <div className="flex flex-wrap gap-3 mt-3">
                                <Button size="sm" className="gap-1.5" title="Phím R" onClick={() => onReplay(turn)}>
                                    <LuVolume2 aria-hidden />
                                    Nghe lại
                                    {turn.id === latest && <Kbd className="max-md:hidden bg-sub1 text-main">R</Kbd>}
                                </Button>
                                <Button
                                    size="sm"
                                    className="gap-1.5"
                                    title="Phím D"
                                    disabled={turn.translating === 'busy'}
                                    onClick={() => onTranslate(turn)}
                                >
                                    <LuLanguages aria-hidden />
                                    {translateLabel(turn)}
                                    {turn.id === latest && <Kbd className="max-md:hidden bg-sub1 text-main">D</Kbd>}
                                </Button>
                            </div>
                        )}
                    </div>
                ))}
            </div>
        </section>
    );
}
