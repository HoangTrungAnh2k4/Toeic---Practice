// Đếm chữ trong bài Writing, dùng chung cho phòng thi (hiển thị) và khâu chấm (gửi kèm cho LLM).

/**
 * Độ dài tối đa một câu trả lời (bài luận Q8 ~300–500 từ), chặn bài dài bất thường để khỏi đốt token của key chấm dùng
 * chung. Khớp check `responses_text_answer_length` trên DB (migration 20261126000000).
 */
export const MAX_ANSWER_CHARS = 8000;

export function countWords(text: string): number {
    const trimmed = text.trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
}

/** Danh xưng luôn đứng trước tên ("Mr. Lee"): dấu chấm sau nó không bao giờ hết câu. */
const TITLE_BEFORE = /\b(?:mr|mrs|ms|dr|st|jr|sr|vs)$/i;
/** Viết tắt có thể đứng cuối câu ("at 5 p.m. Then"): chỉ hết câu khi từ sau viết hoa. */
const ABBR_BEFORE = /\b(?:[ap]\.m|etc|e\.g|i\.e|u\.s)$/i;

/** Đếm số câu dựa trên dấu kết thúc câu — dùng để cảnh báo viết quá 1 câu ở Part 1. */
export function countSentences(text: string): number {
    let count = 0;
    let start = 0;
    for (const match of text.matchAll(/[.!?]+(?=\s|$)/g)) {
        // Chỉ xét vài ký tự cuối (viết tắt dài nhất 3 chữ): không quét lại cả bài 8000 ký tự mỗi phím gõ
        const before = text.slice(Math.max(0, match.index - 8), match.index);
        const next = text.slice(match.index + match[0].length).trimStart();
        if (match[0] === '.' && (TITLE_BEFORE.test(before) || (ABBR_BEFORE.test(before) && /^[^A-Z]/.test(next)))) {
            continue;
        }
        if (text.slice(start, match.index).trim()) count++;
        start = match.index + match[0].length;
    }
    return text.slice(start).trim() ? count + 1 : count;
}
