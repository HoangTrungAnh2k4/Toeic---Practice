import { logger } from '@/lib/logger';
import { ProviderQuotaError } from '@/lib/scoring/errors';
import type { Message } from './prompt';

/**
 * Model Gemini, nhiều quota/ngày trước. Free tier giới hạn riêng từng model nên model này hết quota (429), quá tải
 * (5xx/timeout) hay không tồn tại (404) thì gọi model sau.
 */
export const GEMINI_MODELS = [
    'gemini-flash-lite-latest',
    'gemini-3.1-flash-lite',
    'gemini-3.1-flash-lite-preview',
    'gemini-flash-latest',
] as const;

/**
 * Model hết quota (429) hoặc không tồn tại (404) → bỏ qua tới `until` (Infinity = không tồn tại). Dùng chung mọi người
 * dùng trên instance server, mất khi khởi động lại: chỉ ghi lỗi của model, không ghi timeout/5xx của một request.
 */
const skipped = new Map<string, { status: number; until: number }>();

type Content = { role: 'user' | 'model'; parts: { text: string }[] };

class GeminiError extends Error {
    constructor(
        message: string,
        readonly status: number,
    ) {
        super(message);
    }
}

async function call(key: string, model: string, contents: Content[], system: string | null) {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({ ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}), contents }),
        // 3 model lite × 12s + 8s = 44s, chừa chỗ cho Supabase trong maxDuration 60s của route để kịp hoàn lượt
        signal: AbortSignal.timeout(model.includes('lite') ? 12_000 : 8_000),
    }).catch((error: Error) => {
        // Timeout/mất mạng coi như quá tải: thử model sau
        throw new GeminiError(`${model}: ${error.name}`, 503);
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new GeminiError(`${model}: ${response.status} ${data.error?.message ?? ''}`, response.status);
    const parts: { text?: string; thought?: boolean }[] = data.candidates?.[0]?.content?.parts ?? [];
    const text = parts
        .filter((part) => !part.thought)
        .map((part) => part.text ?? '')
        .join('');
    if (!text) {
        const reason = data.promptFeedback?.blockReason ?? data.candidates?.[0]?.finishReason ?? 'unknown';
        // Bị chặn vì nội dung của chính lượt này: đổi model cũng vậy, không được khoá model của người khác
        throw new GeminiError(`${model}: no text (${reason})`, 422);
    }
    return text;
}

/** Gọi Gemini, xoay vòng `GEMINI_MODELS` khi lỗi tạm thời. Mọi model đều 429 → `ProviderQuotaError`. */
export async function askGemini(messages: Message[], system: string | null) {
    const key = process.env.GEMINI_API_KEY;
    if (!key) throw new Error('GEMINI_API_KEY is not configured');
    const contents: Content[] = messages.map((message) => ({
        role: message.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: message.content }],
    }));

    const failures: number[] = [];
    for (const model of GEMINI_MODELS) {
        const skip = skipped.get(model);
        if (skip && skip.until > Date.now()) {
            failures.push(skip.status);
            continue;
        }
        try {
            return { text: await call(key, model, contents, system), model };
        } catch (error) {
            if (!(error instanceof GeminiError) || (error.status !== 404 && error.status !== 429 && error.status < 500)) throw error;
            // Hạn mức theo phút sẽ hồi; hạn mức theo ngày thì phút sau lại 429 nhanh. Timeout/5xx chỉ chuyển model, không khoá
            if (error.status === 404) skipped.set(model, { status: 404, until: Infinity });
            if (error.status === 429) skipped.set(model, { status: 429, until: Date.now() + 60_000 });
            failures.push(error.status);
            logger.warn('coach: gemini model skipped', { reason: error.message });
        }
    }
    // 404 là model đã ngừng, không phải hết quota: chỉ báo hết quota khi có 429 và không có lỗi nào khác
    if (failures.includes(429) && failures.every((status) => status === 429 || status === 404)) {
        throw new ProviderQuotaError('Gemini');
    }
    throw new Error(`Gemini failed on every model (${failures.join(', ')})`);
}
