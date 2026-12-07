'use client';

import Link from 'next/link';
import { useCallback } from 'react';
import { LuFileX } from 'react-icons/lu';
import { LoadError } from '@/components/load-error';
import { buttonVariants } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useAsync } from '@/hooks/use-async';
import { getClip, listCategories } from '@/lib/listening/clips';
import { cn } from '@/lib/utils';
import type { ClipFormValues } from '../_lib/clipSchema';
import ClipEditor from './ClipEditor';

const EMPTY: ClipFormValues = { title: '', category: '', youtube: '', published: false, lines: [] };

/** Đọc clip bằng phiên admin (RLS mới trả clip nháp). Không có clip trả `false` vì `null` là "đang tải" của `useAsync`. */
async function loadValues(id: string | null): Promise<{ values: ClipFormValues; categories: string[] } | false> {
    const [clip, categories] = await Promise.all([id ? getClip(id) : null, listCategories()]);
    if (!id) return { values: EMPTY, categories };
    if (!clip) return false;
    const values = {
        title: clip.title,
        category: clip.category,
        youtube: `https://www.youtube.com/watch?v=${clip.youtube_id}`,
        published: clip.published,
        lines: clip.lines.map((line) => ({ ...line, vi: line.vi ?? '' })),
    };
    return { values, categories };
}

export default function ClipEditorLoader({ id }: { id: string | null }) {
    const { data, failed, retry } = useAsync(useCallback(() => loadValues(id), [id]));

    if (failed) return <LoadError message="Không tải được clip." onRetry={retry} />;
    if (data === null) {
        return (
            <div className="flex flex-col gap-6" aria-busy="true" aria-label="Đang tải clip">
                <Skeleton className="rounded-xl w-full h-48" />
                <Skeleton className="rounded-xl w-full h-96" />
            </div>
        );
    }
    if (data === false) {
        return (
            <div
                role="alert"
                className="flex flex-col items-center gap-3 bg-card shadow-sm px-4 py-12 border border-sub2/30 rounded-xl text-center"
            >
                <LuFileX className="size-6 text-sub2" aria-hidden="true" />
                <p className="font-semibold text-main text-sm">Không tìm thấy clip</p>
                <Link
                    href="/exam-management/clips"
                    className={cn(buttonVariants({ variant: 'primary', size: 'sm' }), 'text-xs')}
                >
                    Về danh sách clip
                </Link>
            </div>
        );
    }
    return <ClipEditor id={id} defaultValues={data.values} categories={data.categories} />;
}
