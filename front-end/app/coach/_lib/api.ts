import type { Level, Message, Scenario } from '@/lib/coach/prompt';

const ERROR_MESSAGE: Record<string, string> = {
    daily_limit: 'Bạn đã dùng hết lượt luyện nói hôm nay. Quay lại vào ngày mai nhé.',
    provider_limit: 'AI đang quá tải. Đợi khoảng một phút rồi thử lại.',
    ai_failed: 'AI không trả lời được. Thử lại nhé.',
    invalid_body: 'Yêu cầu không hợp lệ. Bấm Trò chuyện mới để bắt đầu lại.',
};

type Body =
    | { kind: 'reply'; scenario: Scenario; level: Level; about: string; history: Message[] }
    | { kind: 'translate'; text: string };

/** Gọi `/api/coach`; lỗi ném `Error` với câu báo tiếng Việt để hiện thẳng lên UI. */
export async function askCoach(body: Body): Promise<{ text: string; model: string }> {
    const response = await fetch('/api/coach', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    }).catch(() => {
        throw new Error('Mất kết nối mạng. Kiểm tra mạng rồi thử lại.');
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(ERROR_MESSAGE[data.error] ?? 'Có lỗi xảy ra. Thử lại sau.');
    return data;
}
