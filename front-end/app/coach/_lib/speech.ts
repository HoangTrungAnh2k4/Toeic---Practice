// Web Speech recognition chưa có trong DOM lib của TypeScript: khai báo phần dùng tới
type Result = { isFinal: boolean; 0: { transcript: string } };
export type Recognition = {
    lang: string;
    continuous: boolean;
    interimResults: boolean;
    onresult: (event: { resultIndex: number; results: ArrayLike<Result> }) => void;
    onerror: (event: { error: string }) => void;
    onend: () => void;
    start(): void;
    stop(): void;
};

/** `null` khi trình duyệt không nhận dạng giọng nói được (Firefox, Safari cũ). */
export function createRecognition(): Recognition | null {
    const w = window as unknown as {
        SpeechRecognition?: new () => Recognition;
        webkitSpeechRecognition?: new () => Recognition;
    };
    const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
    return SR ? new SR() : null;
}

/** `null` khi trình duyệt không đọc to được (một số in-app browser/WebView): coach vẫn chạy, chỉ không có tiếng. */
export const tts = typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;

const natural = (voice: SpeechSynthesisVoice) => /natural/i.test(voice.name);

/** Giọng tiếng Anh, giọng "Natural" của Edge (đỡ giống robot) và en-US lên trước. */
export const englishVoices = () =>
    (tts?.getVoices() ?? [])
        .filter((voice) => voice.lang.startsWith('en'))
        .sort(
            (a, b) =>
                Number(natural(b)) - Number(natural(a)) || Number(b.lang === 'en-US') - Number(a.lang === 'en-US'),
        );

export const pickVoice = (voices: SpeechSynthesisVoice[], saved: string) =>
    voices.find((voice) => voice.name === saved) ||
    voices.find((voice) => natural(voice) && voice.lang === 'en-US') ||
    voices[0];

export const voiceLabel = (voice: SpeechSynthesisVoice) =>
    `${voice.name.replace(/^Microsoft /, '').replace(/ Online \(Natural\)/, ' (Natural)')} · ${voice.lang}`;
