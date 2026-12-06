import { NextResponse } from 'next/server';
import { z } from 'zod';
import { askGemini } from '@/lib/coach/gemini';
import {
    LEVELS,
    MAX_ABOUT_CHARS,
    historyChars,
    MAX_HISTORY,
    MAX_HISTORY_CHARS,
    MAX_MESSAGE_CHARS,
    SCENARIOS,
    systemPrompt,
    translatePrompt,
    type Level,
    type Scenario,
} from '@/lib/coach/prompt';
import { fail, logger } from '@/lib/logger';
import { ProviderQuotaError } from '@/lib/scoring/errors';
import { scoringQuota } from '@/lib/scoring/quota';
import { createServerSupabase } from '@/lib/supabase-server';

// Xoay vòng tối đa 4 model Gemini, tổng tối đa 44s (xem lib/coach/gemini.ts)
export const maxDuration = 60;

const keys = <T extends object>(object: T) => Object.keys(object) as [keyof T & string, ...(keyof T & string)[]];

// System prompt dựng ở server từ scenario/level, nhưng `about` và lịch sử vẫn là text tuỳ ý của người dùng:
// thứ chặn việc dùng key như LLM miễn phí là quota mỗi ngày và giới hạn độ dài, không phải prompt
const body = z.discriminatedUnion('kind', [
    z.object({
        kind: z.literal('reply'),
        scenario: z.enum(keys(SCENARIOS)),
        level: z.enum(keys(LEVELS)),
        about: z.string().max(MAX_ABOUT_CHARS),
        history: z
            .array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().min(1).max(MAX_MESSAGE_CHARS) }))
            .min(1)
            .max(MAX_HISTORY)
            .refine((history) => historyChars(history) <= MAX_HISTORY_CHARS),
    }),
    z.object({ kind: z.literal('translate'), text: z.string().min(1).max(MAX_MESSAGE_CHARS) }),
]);

/** Một lượt AI của trang luyện nói: câu trả lời tiếp theo của coach, hoặc dịch một câu sang tiếng Việt. Trừ quota mỗi lượt. */
export async function POST(request: Request) {
    const parsed = body.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return fail('invalid_body', 400);
    const input = parsed.data;

    const supabase = await createServerSupabase();
    const { data: auth } = await supabase.auth.getClaims();
    const quota = scoringQuota(request, auth?.claims.sub ?? null, 'coach');

    try {
        if (!(await quota.consume())) return fail('daily_limit', 429);
    } catch (error) {
        logger.error('coach: quota failed', { error });
        return fail('server_error', 500);
    }

    try {
        const out =
            input.kind === 'reply'
                ? await askGemini(input.history, systemPrompt(input.scenario as Scenario, input.level as Level, input.about))
                : await askGemini([{ role: 'user', content: translatePrompt(input.text) }], null);
        return NextResponse.json({ text: out.text, model: out.model.replace(/^gemini-/, '') });
    } catch (error) {
        await quota.refund();
        if (error instanceof ProviderQuotaError) return fail('provider_limit', 429);
        logger.error('coach: gemini failed', { error, kind: input.kind });
        return fail('ai_failed', 502);
    }
}
