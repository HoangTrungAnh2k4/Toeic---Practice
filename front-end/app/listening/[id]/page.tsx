import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache, Suspense } from 'react';
import { ClipPlayer } from '@/components/listening/clip-player';
import { Skeleton } from '@/components/ui/skeleton';
import { getClip } from '@/lib/listening/clips';
import { createServerSupabase } from '@/lib/supabase-server';

interface ClipPageProps {
    params: Promise<{ id: string }>;
}

// Session client: an admin can open a draft to preview it. cache(): metadata and page share one query per request
const loadClip = cache(async (id: string) => getClip(id, await createServerSupabase()));

export async function generateMetadata({ params }: ClipPageProps): Promise<Metadata> {
    const clip = await loadClip((await params).id);
    return { title: clip ? `${clip.title} | Luyện nghe | Toeco` : 'Luyện nghe | Toeco' };
}

async function ClipContent({ params }: ClipPageProps) {
    const { id } = await params;
    const clip = await loadClip(id);
    if (!clip || clip.lines.length === 0) notFound();

    return (
        <>
            <h1 className="font-bold text-main text-2xl tracking-tight">{clip.title}</h1>
            <ClipPlayer key={clip.id} youtubeId={clip.youtube_id} lines={clip.lines} />
        </>
    );
}

export default function ClipPage({ params }: ClipPageProps) {
    return (
        <main className="flex flex-col gap-6 mx-auto w-full min-w-0 max-w-360">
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
