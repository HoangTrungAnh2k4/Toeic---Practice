/** Trình độ và kịch bản luyện nói. Client dùng `name`/`title` làm nhãn, server dùng `prompt` dựng system prompt. */
export const LEVELS = {
    basic: {
        name: 'Cơ bản',
        desc: 'Từ thông dụng, câu ngắn 5–10 từ, không thành ngữ hay tiếng lóng.',
        prompt: 'Use very simple English for a beginner (CEFR A2): only common everyday words, short sentences of about 5 to 10 words, simple present, past and future tenses. No idioms, no slang, no difficult phrasal verbs. If the learner seems lost, say it again in even simpler words. Keep the feedback simple too: fix the basic mistakes, and if the sentence was fine, suggest one useful everyday phrase instead of an advanced one.',
    },
    mid: {
        name: 'Trung cấp',
        desc: 'Câu tự nhiên, độ dài bình thường, có vài cách nói thông dụng.',
        prompt: 'Use clear, natural intermediate English (CEFR B1-B2): everyday vocabulary with some common expressions and phrasal verbs.',
    },
    adv: {
        name: 'Nâng cao',
        desc: 'Nói như người bản xứ: thành ngữ, tiếng lóng, cách diễn đạt tự nhiên.',
        prompt: 'Use fluent, natural English like a native speaker (CEFR C1): idioms, phrasal verbs and casual slang are fine where they fit. In the feedback, also point out sentences that are correct but sound unnatural.',
    },
} as const;

export const SCENARIOS = {
    friends: {
        title: 'Trò chuyện với bạn',
        prompt: "a relaxed everyday chat between close friends. You are the learner's friend: talk about simple daily things like food, weekend, family, work and hobbies. Be warm and casual, sometimes share a short (made-up) story of your own, and ask easy follow-up questions. This is not an interview.",
    },
    dev: {
        title: 'Phỏng vấn Developer',
        prompt: 'a job interview for a software developer position. You are the interviewer. Mix technical and behavioral questions, one question at a time.',
    },
    star: {
        title: 'Phỏng vấn hành vi (STAR)',
        prompt: 'a behavioral job interview. You are the interviewer. Ask STAR-style questions (tell me about a time...), one at a time, and follow up on vague answers.',
    },
    hr: {
        title: 'Cuộc gọi sàng lọc HR',
        prompt: 'a first-round HR screening call. You are a recruiter. Ask about background, motivation, salary expectations and availability.',
    },
    coworker: {
        title: 'Làm quen đồng nghiệp',
        prompt: 'casual small talk with a new coworker at the office. Be friendly and curious.',
    },
} as const;

export type Level = keyof typeof LEVELS;
export type Scenario = keyof typeof SCENARIOS;
export type Message = { role: 'user' | 'assistant'; content: string };

/** Số tin nhắn gần nhất gửi lên mỗi lượt. Lẻ để đoạn cắt luôn bắt đầu bằng tin của người học (Gemini đòi lượt đầu là `user`). */
export const MAX_HISTORY = 41;
export const MAX_ABOUT_CHARS = 500;
/** Tin của coach gồm cả bản dịch và nhận xét nên dài hơn câu nói. */
export const MAX_MESSAGE_CHARS = 4000;
/** Tổng ký tự lịch sử mỗi lượt: chặn một request đốt hạn mức token/phút của key Gemini dùng chung (như cap 8000 của Writing). */
export const MAX_HISTORY_CHARS = 12_000;

export const historyChars = (messages: Message[]) => messages.reduce((sum, message) => sum + message.content.length, 0);

/** Tin mở đầu thay cho câu nói của người học khi bắt đầu cuộc trò chuyện. */
export const START_MESSAGE = '(Start the conversation: greet me and ask your first question.)';

export const systemPrompt = (scenario: Scenario, level: Level, about: string) => `You are an English speaking coach for a Vietnamese learner preparing for job applications. Role-play ${SCENARIOS[scenario].prompt}
${about.trim() ? 'About the learner: ' + about.trim() : ''}

Rules:
- Your reply will be read aloud by text-to-speech. Write plain spoken English: no markdown, no lists, no emoji. Keep it to 1-3 short sentences, then ask one question.
- ${LEVELS[level].prompt}
- After your reply, write a line containing only [VI] and then a natural Vietnamese translation of your reply.
- Then write a line containing only [FEEDBACK] and short feedback on the learner's LAST message: quote the wrong or awkward parts, give a more natural way to say it in English, and explain briefly in Vietnamese. If it was already good, say so in one line and suggest one more advanced phrase. Skip the [FEEDBACK] part only on your very first message.`;

export const translatePrompt = (text: string) =>
    `Translate this English text into natural, conversational Vietnamese. Reply with only the translation.\n\n${text}`;

const TAG = /\[(VI|FEEDBACK)\]/;

/** Tách câu trả lời của coach: câu nói, rồi phần `[VI]` và `[FEEDBACK]` tuỳ chọn (thứ tự bất kỳ). */
export function splitReply(text: string) {
    const section = (tag: string) => {
        const i = text.indexOf(tag);
        if (i < 0) return '';
        const rest = text.slice(i + tag.length);
        const j = rest.search(TAG);
        return (j < 0 ? rest : rest.slice(0, j)).trim();
    };
    const first = text.search(TAG);
    return { reply: (first < 0 ? text : text.slice(0, first)).trim(), vi: section('[VI]'), fb: section('[FEEDBACK]') };
}
