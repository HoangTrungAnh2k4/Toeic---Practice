'use client';

import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { LuSlidersHorizontal } from 'react-icons/lu';
import Button from '@/components/ui/button';
import { Kbd } from '@/components/ui/kbd';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
    historyChars,
    MAX_HISTORY,
    MAX_HISTORY_CHARS,
    MAX_MESSAGE_CHARS,
    SCENARIOS,
    START_MESSAGE,
    splitReply,
    type Message,
    type Scenario,
} from '@/lib/coach/prompt';
import { cn } from '@/lib/utils';
import { askCoach } from '../_lib/api';
import { loadSettings, saveSettings, type CoachSettings } from '../_lib/settings';
import { createRecognition, englishVoices, pickVoice, tts, type Recognition } from '../_lib/speech';
import { CoachSettingsSheet } from './CoachSettingsSheet';
import { CoachTranscript, type Turn } from './CoachTranscript';

/** start: chưa bắt đầu | idle: tới lượt bạn nói */
type Stage = 'start' | 'idle' | 'listening' | 'thinking' | 'speaking';
const TALK_LABEL: Record<Stage, string> = {
    start: 'Bắt đầu',
    idle: 'Bấm để nói',
    listening: 'Xong, gửi',
    thinking: 'Đang nghĩ…',
    speaking: 'Ngắt lời và nói',
};
const SCENARIO_ITEMS = Object.entries(SCENARIOS).map(([value, scenario]) => ({ value, label: scenario.title }));

/** State mà callback bất đồng bộ (API, mic, TTS) cũng đọc được bản mới nhất. */
function useLive<T>(initial: T | (() => T)) {
    const [value, setValue] = useState(initial);
    const ref = useRef(value);
    const set = useCallback((next: T) => {
        ref.current = next;
        setValue(next);
    }, []);
    return [value, set, ref] as const;
}

/** Phòng luyện nói: nói tiếng Anh với AI coach (nhận dạng giọng nói + đọc to bằng Web Speech API của trình duyệt). */
export default function CoachRoom() {
    const [settings, setSettings, settingsRef] = useLive<CoachSettings>(loadSettings);
    const [stage, setStage, stageRef] = useLive<Stage>('start');
    const [open, setOpen, openRef] = useLive(false);
    const [voices, setVoices, voicesRef] = useLive<SpeechSynthesisVoice[]>(englishVoices);
    const [turns, setTurns] = useState<Turn[]>([]);
    const [caption, setCaption] = useState({ text: '', you: false });
    const [status, setStatus] = useState({ text: '', err: false });

    const history = useRef<Message[]>([]);
    const nextId = useRef(0);
    const rec = useRef<Recognition | null>(null);
    const wantSend = useRef(false);
    // Rời trang khi coach đang nghĩ: câu trả lời về muộn không được đọc to ở trang khác
    const mounted = useRef(true);

    const say = (text: string, you = false) => setCaption({ text, you });
    const note = (text: string, err = false) => setStatus({ text, err });
    const patchTurn = (id: number, patch: Partial<Turn>) =>
        setTurns((list) => list.map((turn) => (turn.id === id ? { ...turn, ...patch } : turn)));

    function speak(text: string) {
        tts?.cancel();
        if (!tts || !text || !mounted.current) return;
        const utterance = new SpeechSynthesisUtterance(text);
        const name = pickVoice(voicesRef.current, settingsRef.current.voice)?.name;
        utterance.voice = tts.getVoices().find((voice) => voice.name === name) || null;
        utterance.lang = 'en-US';
        utterance.rate = settingsRef.current.rate;
        utterance.onstart = () => {
            if (stageRef.current === 'idle') setStage('speaking');
        };
        const done = () => {
            if (stageRef.current === 'speaking') setStage('idle');
        };
        utterance.onend = done;
        utterance.onerror = done;
        tts.speak(utterance);
    }

    const testVoice = () => speak('Hi! This is how I sound. Nice to meet you.');

    function changeSettings(patch: Partial<CoachSettings>) {
        setSettings({ ...settingsRef.current, ...patch });
        saveSettings(patch);
        if (patch.voice) testVoice();
    }

    async function send(userText: string | null) {
        if (stageRef.current === 'thinking') return;
        const before = stageRef.current;
        setStage('thinking');

        const meId = userText ? ++nextId.current : 0;
        const coachId = ++nextId.current;
        if (userText) setTurns((list) => [...list, { id: meId, who: 'me', text: userText }]);
        setTurns((list) => [...list, { id: coachId, who: 'coach', text: '' }]);
        history.current.push({ role: 'user', content: userText ?? START_MESSAGE });

        const startedAt = Date.now();
        note('');
        const tick = setInterval(() => note(`${Math.round((Date.now() - startedAt) / 1000)}s`), 1000);
        try {
            const { scenario, level, about } = settingsRef.current;
            // Cắt tin quá dài thay vì để server từ chối: một tin dài sẽ làm hỏng mọi lượt sau vì lịch sử gửi lại mỗi lượt
            let recent = history.current
                .slice(-MAX_HISTORY)
                .map((message) => ({ ...message, content: message.content.slice(0, MAX_MESSAGE_CHARS) }));
            // Bỏ từng cặp tin cũ nhất cho vừa giới hạn tổng của server; bỏ theo cặp để tin đầu vẫn là của người học
            while (recent.length > 1 && historyChars(recent) > MAX_HISTORY_CHARS) recent = recent.slice(2);
            const out = await askCoach({ kind: 'reply', scenario, level, about, history: recent });
            const parts = splitReply(out.text);
            // Model chỉ trả bản dịch/nhận xét mà không có câu nói: coi như lỗi, chưa ghi vào lịch sử
            if (!parts.reply) throw new Error('AI không trả lời được. Thử lại nhé.');
            history.current.push({ role: 'assistant', content: out.text });
            patchTurn(coachId, { text: parts.reply, done: true, vi: parts.vi, model: out.model });
            if (meId && parts.fb) patchTurn(meId, { feedback: parts.fb });
            say(parts.reply);
            note('');
            setStage('idle');
            speak(parts.reply);
        } catch (error) {
            history.current.pop();
            setTurns((list) => list.filter((turn) => turn.id !== coachId));
            say('');
            setStage(before === 'start' ? 'start' : 'idle');
            note((error as Error).message, true);
        } finally {
            clearInterval(tick);
        }
    }

    function stopMic() {
        if (!rec.current) return;
        wantSend.current = false;
        rec.current.onend = () => {};
        rec.current.stop();
        rec.current = null;
    }

    function restart() {
        if (stageRef.current === 'thinking') return;
        stopMic();
        tts?.cancel();
        history.current = [];
        setTurns([]);
        say('');
        note('');
        setStage('start');
        void send(null);
    }

    function startMic() {
        const recognition = createRecognition();
        if (!recognition)
            return note('Trình duyệt này không nhận dạng được giọng nói. Hãy dùng Edge hoặc Chrome.', true);
        tts?.cancel();
        let finalText = '';
        let failed = false;
        wantSend.current = true;
        rec.current = recognition;
        recognition.lang = 'en-US';
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.onresult = (event) => {
            let interim = '';
            for (let i = event.resultIndex; i < event.results.length; i++) {
                if (event.results[i].isFinal) finalText += event.results[i][0].transcript + ' ';
                else interim += event.results[i][0].transcript;
            }
            say((finalText + interim).trim(), true);
        };
        recognition.onerror = (event) => {
            if (event.error === 'no-speech') return; // im lặng: onend báo "Chưa nghe được gì"
            // onend chạy ngay sau lỗi: đánh dấu để câu báo lỗi không bị câu "Chưa nghe được gì" đè lên
            failed = true;
            note(
                event.error === 'not-allowed'
                    ? 'Micro đang bị chặn. Bấm biểu tượng ổ khoá trên thanh địa chỉ để cho phép.'
                    : 'Lỗi micro: ' + event.error,
                true,
            );
        };
        recognition.onend = () => {
            const said = finalText.trim();
            rec.current = null;
            setStage('idle');
            if (wantSend.current && said) void send(said);
            else {
                say('');
                if (wantSend.current && !failed) note('Chưa nghe được gì. Thử nói lại nhé.');
            }
        };
        recognition.start();
        setStage('listening');
        say('', true);
        note('');
    }

    function onTalk() {
        const current = stageRef.current;
        if (current === 'start') return void send(null);
        if (current === 'listening') return rec.current?.stop();
        if (current === 'idle' || current === 'speaking') startMic();
    }

    function replay(turn: Turn) {
        if (stageRef.current !== 'idle' && stageRef.current !== 'speaking') return;
        say(turn.text);
        speak(turn.text);
    }

    // Bản dịch thường có sẵn trong câu trả lời ([VI]); chỉ gọi API khi model bỏ sót
    async function translate(turn: Turn) {
        if (turn.translating === 'busy') return;
        if (turn.vi) return patchTurn(turn.id, { showVi: !turn.showVi });
        patchTurn(turn.id, { translating: 'busy' });
        try {
            const out = await askCoach({ kind: 'translate', text: turn.text.slice(0, MAX_MESSAGE_CHARS) });
            patchTurn(turn.id, { vi: out.text, showVi: true, translating: undefined });
        } catch (error) {
            patchTurn(turn.id, { translating: 'failed' });
            note((error as Error).message, true);
        }
    }

    // Phím tắt: Space = nói, R = nghe lại, D = dịch (câu mới nhất). Dùng e.code để bộ gõ Telex/Unikey vẫn khớp.
    const onKey = useEffectEvent((event: KeyboardEvent) => {
        if (event.repeat || openRef.current || event.ctrlKey || event.metaKey || event.altKey) return;
        const target = event.target as Element;
        if (target.closest('input, textarea, select, [role=combobox], [role=listbox]')) return;
        if (event.code === 'Space') {
            if (target.id === 'coach-talk') return; // nút nói đang focus tự xử lý Space
            event.preventDefault();
            return onTalk();
        }
        const action = { KeyR: replay, KeyD: translate }[event.code];
        const latest = turns.findLast((turn) => turn.done);
        if (action && latest) {
            event.preventDefault();
            void action(latest);
        }
    });
    const onUnmount = useEffectEvent(() => {
        mounted.current = false;
        stopMic();
        tts?.cancel();
    });

    useEffect(() => {
        mounted.current = true;
        const keydown = (event: KeyboardEvent) => onKey(event);
        const loadVoices = () => setVoices(englishVoices());
        document.addEventListener('keydown', keydown);
        tts?.addEventListener('voiceschanged', loadVoices);
        return () => {
            document.removeEventListener('keydown', keydown);
            tts?.removeEventListener('voiceschanged', loadVoices);
            onUnmount();
        };
    }, [setVoices]);

    const orb = stage === 'start' ? 'idle' : stage;

    return (
        <main className="flex flex-col gap-4 mx-auto w-full max-w-360 lg:h-[calc(100dvh-2rem)]">
            <header className="flex flex-wrap items-center gap-3">
                <Select
                    items={SCENARIO_ITEMS}
                    value={settings.scenario}
                    // Đang chờ coach trả lời thì không đổi được: restart() bỏ qua lúc thinking, kịch bản mới sẽ chồng lên hội thoại cũ
                    disabled={stage === 'thinking'}
                    onValueChange={(value) => {
                        if (!value) return;
                        changeSettings({ scenario: value as Scenario });
                        if (history.current.length) restart(); // kịch bản mới cần cuộc trò chuyện mới
                    }}
                >
                    <SelectTrigger
                        aria-label="Kịch bản"
                        className="bg-card min-w-56 data-[size=default]:h-10 cursor-pointer"
                    >
                        <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                        {SCENARIO_ITEMS.map((item) => (
                            <SelectItem key={item.value} value={item.value}>
                                {item.label}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
                <Button size="md" disabled={stage === 'thinking'} onClick={restart}>
                    Trò chuyện mới
                </Button>
                <Button
                    size="md"
                    className="px-0 w-10"
                    aria-label="Cài đặt"
                    title="Cài đặt"
                    onClick={() => setOpen(true)}
                >
                    <LuSlidersHorizontal aria-hidden className="size-5" />
                </Button>
            </header>

            <div className="flex-1 gap-4 grid lg:grid-cols-3 min-h-0">
                <section
                    aria-label="Khu vực nói"
                    className="flex flex-col justify-center items-center gap-6 bg-main px-6 py-8 rounded-2xl lg:col-span-2 min-h-96 text-white text-center"
                >
                    <div className="coach-orb" data-state={orb} aria-hidden>
                        <div className="core" />
                    </div>
                    <p
                        aria-live="polite"
                        className={cn(
                            'min-h-20 max-w-xl text-2xl md:text-3xl leading-snug text-balance',
                            caption.you && 'text-success',
                        )}
                    >
                        {caption.text ||
                            (stage === 'listening' ? (
                                <span className="text-sub1/70 text-xl">Đang nghe…</span>
                            ) : stage === 'start' ? (
                                <span className="text-sub1/70 text-xl">
                                    Chọn kịch bản rồi bấm Bắt đầu để coach chào bạn.
                                </span>
                            ) : null)}
                    </p>
                    <div className="flex flex-col items-center gap-2">
                        <Button
                            id="coach-talk"
                            variant="primary"
                            className={cn('px-8 min-w-60 h-14 text-lg', stage === 'listening' && 'bg-success')}
                            disabled={stage === 'thinking'}
                            onClick={onTalk}
                        >
                            {TALK_LABEL[stage]}
                        </Button>
                        <p
                            role="status"
                            className={cn('min-h-5 text-sm', status.err ? 'font-semibold text-sub3' : 'text-sub1/70')}
                        >
                            {status.text}
                        </p>
                        <p className="max-md:hidden flex items-center gap-1.5 text-sub1/70 text-sm [&_kbd]:bg-white/10 [&_kbd]:text-sub1">
                            <Kbd>Space</Kbd> nói, <Kbd>R</Kbd> nghe lại, <Kbd>D</Kbd> dịch
                        </p>
                    </div>
                </section>

                <CoachTranscript turns={turns} onReplay={replay} onTranslate={translate} />
            </div>

            <CoachSettingsSheet
                open={open}
                onOpenChange={setOpen}
                settings={settings}
                onChange={changeSettings}
                voices={voices}
                voice={pickVoice(voices, settings.voice)?.name ?? ''}
                onTestVoice={testVoice}
            />
        </main>
    );
}
