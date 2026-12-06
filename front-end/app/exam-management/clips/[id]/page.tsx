import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { LuChevronRight } from 'react-icons/lu';
import { Skeleton } from '@/components/ui/skeleton';
import ClipEditorLoader from '../_components/ClipEditorLoader';

export const metadata: Metadata = {
    title: 'Soạn clip | Toeco',
};

interface ClipEditorPageProps {
    params: Promise<{ id: string }>;
}

/** Đọc `params` trong `<Suspense>` để khung trang hiện ngay khi chuyển trang (cacheComponents). */
async function Editor({ params }: ClipEditorPageProps) {
    const { id } = await params;
    // key: chuyển sang clip khác thì form tạo lại với dữ liệu mới
    return <ClipEditorLoader key={id} id={id === 'new' ? null : id} />;
}

/** `/exam-management/clips/new` tạo clip mới, `/exam-management/clips/<id>` sửa clip. */
export default function ClipEditorPage({ params }: ClipEditorPageProps) {
    return (
        <main className="flex flex-col gap-6 mx-auto w-full min-w-0 max-w-360">
            <nav
                aria-label="Breadcrumb"
                className="flex items-center gap-1.5 font-semibold text-sub2 text-xs uppercase tracking-wider"
            >
                <Link
                    href="/exam-management/clips"
                    className="hover:text-main rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring transition-colors"
                >
                    Quản trị clip
                </Link>
                <LuChevronRight className="size-3.5" aria-hidden="true" />
                <span className="text-main" aria-current="page">
                    Soạn clip
                </span>
            </nav>
            <Suspense fallback={<Skeleton className="rounded-xl w-full h-96" aria-label="Đang tải clip" />}>
                <Editor params={params} />
            </Suspense>
        </main>
    );
}
