import { z } from 'zod';
import { youtubeId } from '@/lib/listening/srt';

const lineSchema = z.object({
    s: z.number().int().min(0),
    e: z.number().int().min(0),
    text: z.string().trim().min(1, 'Câu thoại đang trống').max(500, 'Tối đa 500 ký tự'),
    vi: z.string().trim().max(500, 'Tối đa 500 ký tự'),
});

export const clipSchema = z.object({
    title: z.string().trim().min(1, 'Nhập tiêu đề clip').max(200, 'Tối đa 200 ký tự'),
    category: z.string().min(1, 'Chọn thể loại'),
    youtube: z
        .string()
        .trim()
        .min(1, 'Dán link YouTube')
        .refine((value) => youtubeId(value) !== null, 'Link YouTube không hợp lệ'),
    published: z.boolean(),
    lines: z
        .array(lineSchema)
        .min(1, 'Chưa có câu thoại nào: nhập file sub tiếng Anh trước')
        .max(2000, 'Tối đa 2000 câu mỗi clip'),
});

export type ClipFormValues = z.infer<typeof clipSchema>;
