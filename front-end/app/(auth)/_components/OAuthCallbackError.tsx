'use client';

import { useSearchParams } from 'next/navigation';
import AuthFormError from './AuthFormError';

/** Lỗi Google OAuth do proxy chuyển về `/login?error=google`. Tách riêng để chỉ lá này cần <Suspense> vì đọc query. */
export default function OAuthCallbackError() {
    const failed = useSearchParams().get('error') === 'google';
    return <AuthFormError message={failed ? 'Đăng nhập Google thất bại, vui lòng thử lại' : undefined} />;
}
