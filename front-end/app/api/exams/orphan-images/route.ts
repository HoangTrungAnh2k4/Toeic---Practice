import { NextResponse } from 'next/server';
import { findOrphanExamImages } from '@/lib/exam-images';
import { serverError } from '@/lib/logger';
import { createAdminSupabase } from '@/lib/supabase-admin';
import { requireAdmin } from '@/lib/supabase-server';

/**
 * Liệt kê ảnh đề mồ côi trên R2 để admin xoá tay; chỉ đọc, không xoá gì. Kiểm vai trò bằng phiên,
 * rồi đọc câu hỏi bằng service_role để thấy cả đề nháp của admin khác (thiếu là báo nhầm ảnh đang dùng).
 */
export async function GET() {
    const supabase = await requireAdmin();
    if (supabase instanceof Response) return supabase;

    const orphans = await findOrphanExamImages(createAdminSupabase()).catch((error: unknown) =>
        serverError('orphan exam images: scan failed', error),
    );
    if (orphans instanceof Response) return orphans;
    return NextResponse.json({ count: orphans.length, orphans });
}
