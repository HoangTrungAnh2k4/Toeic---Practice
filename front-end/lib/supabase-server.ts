import { createServerClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { connection } from 'next/server';
import type { Database } from './database.types';
import { fail, serverError } from './logger';

/**
 * Client Supabase mang phiên của người dùng (đọc từ cookie) cho Server Component. Đọc cookie là dữ liệu theo
 * request nên chỗ gọi phải nằm trong `<Suspense>` (cacheComponents).
 */
export async function createServerSupabase() {
    // supabase-js gọi Date.now() khi đọc phiên, không chạy được lúc prerender/prefetch dù đã có cookie
    await connection();
    const cookieStore = await cookies();
    return createServerClient<Database>(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)!,
        {
            // Như lib/supabase.ts: không tự retry để trang lỗi hiện ngay thay vì chờ ~15s
            db: { retry: false },
            cookies: {
                getAll: () => cookieStore.getAll(),
                setAll: (list) => {
                    try {
                        list.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
                    } catch {
                        // Server Component không ghi được cookie; proxy.ts đã làm mới phiên trước khi render
                    }
                },
            },
        },
    );
}

/** Client mang phiên admin cho Route Handler; `Response` 401/403 khi phải dừng, 500 JSON khi không đọc được vai trò. */
export async function requireAdmin() {
    const supabase = await createServerSupabase();
    const { data } = await supabase.auth.getClaims();
    if (!data?.claims.sub) return fail('unauthorized', 401);
    const admin = await isAdmin(supabase, data.claims.sub).catch((error: unknown) =>
        serverError('require admin: load role failed', error),
    );
    if (admin instanceof Response) return admin;
    if (!admin) return fail('forbidden', 403);
    return supabase;
}

/** `userId` có vai trò admin không, đọc bằng phiên của chính người đó. Lỗi kết nối thì ném. */
export async function isAdmin(supabase: SupabaseClient<Database>, userId: string) {
    const { data, error } = await supabase.from('profiles').select('role').eq('id', userId).maybeSingle();
    if (error) throw error;
    return data?.role === 'admin';
}
