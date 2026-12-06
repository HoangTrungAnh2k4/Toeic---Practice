import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { REMEMBER_COOKIE, sessionCookieOptions } from '@/lib/supabase-cookies';

/** Route cần đăng nhập. Quyền theo role (admin) kiểm tra tiếp ở layout của route. */
const PROTECTED = ['/exam-management'];
/** Route chỉ dành cho khách: đã đăng nhập thì chuyển qua POST_LOGIN. */
const GUEST_ONLY = ['/login', '/register'];
/** Mọi lối vào sau đăng nhập (form, OTP, Google) trỏ về đây; không có trang, proxy chia theo role. */
const POST_LOGIN = '/overview';
/** Phòng thi → kỹ năng của đề (`?id=`). */
const EXAM_ROOMS: Record<string, 'speaking' | 'writing'> = { '/speaking/test': 'speaking', '/writing/test': 'writing' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Làm mới phiên Supabase trong cookie ở mỗi request và chặn sớm khách vào route cần đăng nhập. */
export async function proxy(request: NextRequest) {
    let response = NextResponse.next({ request });
    const remember = request.cookies.get(REMEMBER_COOKIE)?.value !== '0';

    const supabase = createServerClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)!,
        {
            cookies: {
                getAll: () => request.cookies.getAll(),
                setAll: (list) => {
                    list.forEach(({ name, value }) => request.cookies.set(name, value));
                    response = NextResponse.next({ request });
                    list.forEach(({ name, value, options }) =>
                        response.cookies.set(name, value, sessionCookieOptions(remember, value, options)),
                    );
                },
            },
        },
    );

    // getClaims xác thực JWT và làm mới token hết hạn; không được chen code giữa createServerClient và lời gọi này
    const { data } = await supabase.auth.getClaims();

    const { pathname } = request.nextUrl;
    if (!data?.claims && PROTECTED.some((path) => pathname.startsWith(path))) {
        return NextResponse.redirect(new URL('/login', request.url));
    }
    if (data?.claims && GUEST_ONLY.includes(pathname)) {
        return NextResponse.redirect(new URL(POST_LOGIN, request.url));
    }
    // Admin vào quản trị đề, còn lại (kể cả khách mở link cũ) vào thư viện Writing
    if (pathname === POST_LOGIN) {
        // Google OAuth thất bại thì Supabase quay về đây kèm `?error=`: đưa về trang đăng nhập để báo lỗi
        if (request.nextUrl.searchParams.has('error')) {
            return NextResponse.redirect(new URL('/login?error=google', request.url));
        }
        let target = '/writing';
        if (data?.claims) {
            const { data: profile, error } = await supabase
                .from('profiles')
                .select('role')
                .eq('id', data.claims.sub)
                .maybeSingle();
            if (error) console.error('proxy: cannot read role after login', error.message);
            if (profile?.role === 'admin') target = '/exam-management';
        }
        const url = new URL(target, request.url);
        // Giữ query: Google OAuth quay về đây kèm `?code=` để supabase-js đổi lấy session ở trang đích
        url.search = request.nextUrl.search;
        const redirect = NextResponse.redirect(url);
        response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
        return redirect;
    }

    // Phòng thi stream từ <Suspense> nên notFound() trong page chỉ ra status 200; kiểm đề ở đây để trả 404 thật.
    // RLS quyết định: khách/học viên chỉ đọc được đề published, admin đọc được cả nháp (xem trước).
    // Trang clip luyện nghe cũng stream từ <Suspense>: cùng cách, RLS chỉ cho khách/học viên đọc clip đã phát hành.
    const skill = EXAM_ROOMS[pathname];
    const examId = request.nextUrl.searchParams.get('id');
    const clipId = pathname.match(/^\/listening\/([^/]+)$/)?.[1];
    // Id clip không đúng dạng UUID thì chắc chắn không có: 404 luôn, khỏi hỏi DB (Postgres báo lỗi cast)
    let missing = clipId !== undefined && !UUID.test(clipId);
    const lookup =
        skill && examId
            ? supabase.from('exams').select('id').eq('id', examId).eq('skill', skill).maybeSingle()
            : clipId && !missing
              ? supabase.from('clips').select('id').eq('id', clipId).maybeSingle()
              : null;
    if (lookup) {
        const { data: found, error } = await lookup;
        // Có lỗi (id đề sai định dạng, mất kết nối) thì để page tự xử lý như trước
        missing = !error && !found;
    }
    if (missing) {
        // Đường dẫn không có route → Next render app/not-found.tsx với status 404, URL trên trình duyệt giữ nguyên
        const notFound = NextResponse.rewrite(new URL('/_exam-not-found', request.url), { request });
        response.cookies.getAll().forEach((cookie) => notFound.cookies.set(cookie));
        return notFound;
    }

    return response;
}

export const config = {
    // Bỏ qua file tĩnh và ảnh để không gọi Supabase vô ích
    matcher: ['/((?!_next/static|_next/image|favicon.ico|img/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|mp3|wav)$).*)'],
};
