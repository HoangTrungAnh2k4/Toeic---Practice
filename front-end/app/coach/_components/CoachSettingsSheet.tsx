'use client';

import Button from '@/components/ui/button';
import { SegmentedTabs } from '@/components/segmented-tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import { LEVELS, MAX_ABOUT_CHARS, type Level } from '@/lib/coach/prompt';
import type { CoachSettings } from '../_lib/settings';
import { voiceLabel } from '../_lib/speech';

interface CoachSettingsSheetProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    settings: CoachSettings;
    onChange: (patch: Partial<CoachSettings>) => void;
    voices: SpeechSynthesisVoice[];
    /** Tên giọng đang dùng (giọng đã lưu, hoặc giọng mặc định tốt nhất). */
    voice: string;
    onTestVoice: () => void;
}

const LEVEL_OPTIONS = Object.entries(LEVELS).map(([value, level]) => ({ value: value as Level, label: level.name }));

function Group({ title, desc, children }: { title: string; desc: string; children: React.ReactNode }) {
    return (
        <section className="flex flex-col gap-3 bg-card p-4 border border-sub2/30 rounded-xl">
            <div>
                <h3 className="font-semibold text-main">{title}</h3>
                <p className="font-medium text-subText text-sm">{desc}</p>
            </div>
            {children}
        </section>
    );
}

export function CoachSettingsSheet({
    open,
    onOpenChange,
    settings,
    onChange,
    voices,
    voice,
    onTestVoice,
}: CoachSettingsSheetProps) {
    const { rate } = settings;
    const rateText = `${rate.toFixed(2).replace(/0$/, '')}x, ${rate < 0.85 ? 'chậm' : rate <= 1.05 ? 'bình thường' : 'nhanh'}`;
    const voiceItems = voices.map((item) => ({ value: item.name, label: voiceLabel(item) }));

    return (
        <Sheet open={open} onOpenChange={onOpenChange}>
            <SheetContent showCloseButton={false} className="gap-0 bg-canvas data-[side=right]:w-[min(440px,100vw)] data-[side=right]:sm:max-w-none">
                <SheetHeader className="flex-row justify-between items-center bg-card px-5 border-sub2/30 border-b">
                    <div>
                        <SheetTitle className="font-bold text-main text-xl tracking-tight">Cài đặt</SheetTitle>
                        <SheetDescription className="sr-only">Trình độ, giọng đọc và thông tin về bạn</SheetDescription>
                    </div>
                    <SheetClose render={<Button variant="primary" size="sm" />}>Xong</SheetClose>
                </SheetHeader>
                <div className="flex flex-col flex-1 gap-3 p-4 overflow-y-auto">
                    <Group title="Trình độ" desc="Áp dụng cho mọi kịch bản, từ câu trả lời tiếp theo.">
                        <SegmentedTabs
                            options={LEVEL_OPTIONS}
                            value={settings.level}
                            onChange={(level) => onChange({ level })}
                            ariaLabel="Trình độ"
                            className="self-start"
                        />
                        <p className="text-subText text-sm">{LEVELS[settings.level].desc}</p>
                    </Group>

                    <Group title="Giọng đọc" desc='Giọng có chữ "Natural" nghe giống người thật nhất (chỉ có trên Edge).'>
                        {voiceItems.length ? (
                            <div className="flex gap-3">
                                <Select items={voiceItems} value={voice} onValueChange={(next) => next && onChange({ voice: next })}>
                                    <SelectTrigger aria-label="Giọng đọc" className="flex-1 bg-card min-w-0 data-[size=default]:h-10">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {voiceItems.map((item) => (
                                            <SelectItem key={item.value} value={item.value}>
                                                {item.label}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                                <Button size="md" onClick={onTestVoice}>
                                    Nghe thử
                                </Button>
                            </div>
                        ) : (
                            <p className="text-subText text-sm">Trình duyệt này không có giọng đọc tiếng Anh. Hãy dùng Edge hoặc Chrome.</p>
                        )}
                        <div className="flex flex-col gap-1">
                            <div className="flex justify-between items-baseline text-main text-sm">
                                <label htmlFor="coach-rate">Tốc độ</label>
                                <output htmlFor="coach-rate" className="text-subText">
                                    {rateText}
                                </output>
                            </div>
                            <input
                                id="coach-rate"
                                type="range"
                                min={0.5}
                                max={1.3}
                                step={0.05}
                                value={rate}
                                onChange={(event) => onChange({ rate: Number(event.target.value) })}
                                className="py-2 w-full accent-sub3 cursor-pointer"
                            />
                        </div>
                    </Group>

                    <Group title="Về bạn" desc="Kinh nghiệm và vị trí bạn đang ứng tuyển. Coach dùng thông tin này để hỏi sát hơn.">
                        <Textarea
                            aria-label="Về bạn"
                            maxLength={MAX_ABOUT_CHARS}
                            placeholder="VD: 3 năm làm React/Node, đang ứng tuyển remote cho công ty nước ngoài"
                            value={settings.about}
                            onChange={(event) => onChange({ about: event.target.value })}
                            className="bg-card"
                        />
                    </Group>
                </div>
            </SheetContent>
        </Sheet>
    );
}
