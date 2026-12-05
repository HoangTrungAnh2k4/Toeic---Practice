import { LEVELS, MAX_ABOUT_CHARS, SCENARIOS, type Level, type Scenario } from '@/lib/coach/prompt';

export type CoachSettings = { level: Level; scenario: Scenario; voice: string; rate: number; about: string };

const PREFIX = 'toeco:coach.';

/** Cài đặt luyện nói chỉ lưu trên trình duyệt. Bị chặn localStorage thì dùng mặc định, không báo lỗi. */
export function loadSettings(): CoachSettings {
    const get = (key: string) => {
        try {
            return localStorage.getItem(PREFIX + key);
        } catch {
            return null;
        }
    };
    const level = get('level');
    const scenario = get('scenario');
    const rate = Number(get('rate'));
    return {
        level: level && level in LEVELS ? (level as Level) : 'basic',
        scenario: scenario && scenario in SCENARIOS ? (scenario as Scenario) : 'friends',
        voice: get('voice') ?? '',
        rate: rate >= 0.5 && rate <= 1.3 ? rate : 0.8,
        about: (get('about') ?? '').slice(0, MAX_ABOUT_CHARS),
    };
}

export function saveSettings(patch: Partial<CoachSettings>) {
    try {
        for (const [key, value] of Object.entries(patch)) localStorage.setItem(PREFIX + key, String(value));
    } catch {
        // Chế độ riêng tư/hết dung lượng: cài đặt chỉ giữ trong phiên này
    }
}
