'use client';

import dynamic from 'next/dynamic';
import { Skeleton } from '@/components/ui/skeleton';

// Chỉ chạy trên trình duyệt (localStorage, Web Speech API): không có gì để render ở server
const CoachRoom = dynamic(() => import('./CoachRoom'), {
    ssr: false,
    loading: () => (
        <div aria-busy="true" aria-label="Đang tải phòng luyện nói" className="flex flex-col gap-4 mx-auto w-full max-w-360 lg:h-[calc(100dvh-2rem)]">
            <Skeleton className="w-64 h-10" />
            <div className="flex-1 gap-4 grid lg:grid-cols-3">
                <Skeleton className="bg-main/20 rounded-2xl lg:col-span-2 min-h-96" />
                <Skeleton className="rounded-xl min-h-80" />
            </div>
        </div>
    ),
});

export function CoachLoader() {
    return <CoachRoom />;
}
