import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { Suspense } from 'react';
import { LuClapperboard } from 'react-icons/lu';
import { Skeleton } from '@/components/ui/skeleton';
import { clipThumbnail, listClips } from '@/lib/listening/clips';
import { createServerSupabase } from '@/lib/supabase-server';

export const metadata: Metadata = {
    title: 'Luyện nghe qua phim | Toeco',
    description: 'Nghe tiếng Anh tự nhiên qua clip phim, hoạt hình: lời thoại chạy theo từng từ, kèm sub tiếng Việt.',
};

async function ClipGrid() {
    const clips = await listClips(true, await createServerSupabase());

    if (clips.length === 0) {
        return (
            <div className="flex flex-col items-center gap-2 bg-card shadow-sm px-4 py-12 border border-sub2/30 rounded-xl text-center">
                <span className="flex justify-center items-center bg-sub1 rounded-full size-12 text-sub2">
                    <LuClapperboard className="size-6" aria-hidden="true" />
                </span>
                <p className="font-semibold text-main text-sm">Chưa có clip nào</p>
                <p className="text-subText text-xs">Clip mới sẽ xuất hiện ở đây khi được phát hành.</p>
            </div>
        );
    }

    return (
        <ul className="gap-5 grid sm:grid-cols-2 xl:grid-cols-3">
            {clips.map((clip) => (
                <li key={clip.id}>
                    <Link
                        href={`/listening/${clip.id}`}
                        className="group flex flex-col bg-card shadow-sm hover:shadow-md border border-sub2/30 rounded-xl overflow-hidden transition-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                        <span className="relative bg-main aspect-video">
                            <Image
                                src={clipThumbnail(clip.youtube_id)}
                                alt=""
                                fill
                                unoptimized
                                className="object-cover group-hover:scale-105 transition-transform"
                            />
                        </span>
                        <span className="p-4 font-semibold text-main text-sm">{clip.title}</span>
                    </Link>
                </li>
            ))}
        </ul>
    );
}

export default function ListeningPage() {
    return (
        <main className="flex flex-col gap-6 mx-auto w-full min-w-0 max-w-360">
            <header className="flex flex-col gap-1">
                <h1 className="font-bold text-main text-2xl tracking-tight">Luyện nghe qua phim</h1>
                <p className="font-medium text-subText text-sm">
                    Xem clip, dò theo lời thoại chạy từng từ. Bấm vào câu bất kỳ để nghe lại từ chỗ đó.
                </p>
            </header>
            <Suspense
                fallback={
                    <div className="gap-5 grid sm:grid-cols-2 xl:grid-cols-3" aria-busy="true" aria-label="Đang tải clip">
                        {Array.from({ length: 3 }, (_, i) => (
                            <Skeleton key={i} className="rounded-xl aspect-video" />
                        ))}
                    </div>
                }
            >
                <ClipGrid />
            </Suspense>
        </main>
    );
}
