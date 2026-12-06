import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { LuChevronRight } from 'react-icons/lu';
import { ClipPlayer } from '@/components/listening/clip-player';
import { Skeleton } from '@/components/ui/skeleton';
import { getClip } from '@/lib/listening/clips';
import { createServerSupabase } from '@/lib/supabase-server';

export const metadata: Metadata = {
    title: 'Luyện nghe | Toeco',
};

interface ClipPageProps {
    params: Promise<{ id: string }>;
}

async function ClipContent({ params }: ClipPageProps) {
    const { id } = await params;
    // Session client: an admin can open a draft to preview it
    const clip = await getClip(id, await createServerSupabase());
    if (!clip || clip.lines.length === 0) notFound();

    return (
        <>
            <h1 className="font-bold text-main text-2xl tracking-tight">{clip.title}</h1>
            <ClipPlayer youtubeId={clip.youtube_id} lines={clip.lines} />
        </>
    );
}

export default function ClipPage({ params }: ClipPageProps) {
    return (
        <main className="flex flex-col gap-6 mx-auto w-full min-w-0 max-w-360">
            <nav
                aria-label="Breadcrumb"
                className="flex items-center gap-1.5 font-semibold text-sub2 text-xs uppercase tracking-wider"
            >
                <Link
                    href="/listening"
                    className="hover:text-main rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring transition-colors"
                >
                    Luyện nghe
                </Link>
                <LuChevronRight className="size-3.5" aria-hidden="true" />
                <span className="text-main" aria-current="page">
                    Clip
                </span>
            </nav>
            <Suspense
                fallback={
                    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Đang tải clip">
                        <Skeleton className="w-80 h-8" />
                        <Skeleton className="rounded-xl w-full aspect-video" />
                    </div>
                }
            >
                <ClipContent params={params} />
            </Suspense>
        </main>
    );
}
