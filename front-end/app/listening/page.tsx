import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { Suspense } from 'react';
import { LuClapperboard } from 'react-icons/lu';
import { SegmentedTabs } from '@/components/segmented-tabs';
import { Skeleton } from '@/components/ui/skeleton';
import { clipThumbnail, listCategories, listClips } from '@/lib/listening/clips';

export const metadata: Metadata = {
    title: 'Luyện nghe qua phim | Toeco',
    description: 'Nghe tiếng Anh tự nhiên qua clip phim, hoạt hình: lời thoại chạy theo từng từ, kèm sub tiếng Việt.',
};

interface ListeningPageProps {
    searchParams: Promise<{ category?: string | string[] }>;
}

async function ClipGrid({ searchParams }: ListeningPageProps) {
    const [{ category: param }, categories, all] = await Promise.all([searchParams, listCategories(), listClips(true)]);
    // '' = Tất cả (tên thể loại không thể rỗng); thể loại sai hoặc đã xóa cũng quay về Tất cả
    const category = typeof param === 'string' && categories.includes(param) ? param : '';
    // Đếm và lọc tại chỗ: một query cho mọi thể loại (listClips đã giới hạn 200 clip)
    // Null prototype: a category named `constructor`/`toString` must not hit Object.prototype
    const byCategory: Record<string, number> = Object.create(null);
    for (const clip of all) byCategory[clip.category] = (byCategory[clip.category] ?? 0) + 1;
    const clips = category ? all.filter((clip) => clip.category === category) : all;
    const total = all.length;

    if (total === 0) {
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

    const counts = { ...byCategory, '': total };
    // Chỉ hiện thể loại đang có clip, kể cả thể loại đang chọn qua URL
    const tabs = [
        { value: '', label: 'Tất cả', href: '/listening' },
        ...categories
            .filter((name) => Object.hasOwn(byCategory, name) || name === category)
            .map((name) => ({ value: name, label: name, href: `/listening?category=${encodeURIComponent(name)}` })),
    ];

    return (
        <>
            <SegmentedTabs
                options={tabs}
                value={category}
                counts={counts}
                ariaLabel="Lọc theo thể loại"
                className="self-start"
            />
            {clips.length === 0 && (
                <p className="py-12 text-subText text-sm text-center">Thể loại này chưa có clip nào.</p>
            )}
            <ul className="gap-4 grid grid-cols-2 lg:grid-cols-4">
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
                            <span className="p-3 font-semibold text-main text-sm line-clamp-2">{clip.title}</span>
                        </Link>
                    </li>
                ))}
            </ul>
        </>
    );
}

export default function ListeningPage({ searchParams }: ListeningPageProps) {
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
                    <div className="gap-4 grid grid-cols-2 lg:grid-cols-4" aria-busy="true" aria-label="Đang tải clip">
                        {Array.from({ length: 4 }, (_, i) => (
                            <Skeleton key={i} className="rounded-xl aspect-video" />
                        ))}
                    </div>
                }
            >
                <ClipGrid searchParams={searchParams} />
            </Suspense>
        </main>
    );
}
