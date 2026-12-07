'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useState } from 'react';
import { LuEye, LuEyeOff, LuInbox, LuPencil, LuPlay, LuPlus, LuTrash2 } from 'react-icons/lu';
import { LoadError } from '@/components/load-error';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogMedia,
    AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { buttonVariants } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAsync } from '@/hooks/use-async';
import { type ClipSummary, clipThumbnail, deleteClip, listClips, setClipPublished } from '@/lib/listening/clips';
import { cn } from '@/lib/utils';

/** Chạy phía client để dùng phiên admin: RLS mới trả cả clip nháp. */
const loadClips = () => listClips(false);

const ICON_ACTION_CLASS =
    'inline-flex justify-center items-center bg-white border border-sub2/30 rounded-lg size-8 text-main transition-colors cursor-pointer hover:bg-sub1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 disabled:cursor-not-allowed';

type Update = (list: ClipSummary[]) => ClipSummary[];

const formatDate = (iso: string) => new Date(iso).toLocaleDateString('vi-VN');

export default function ClipList() {
    const { data, failed, retry } = useAsync(loadClips);
    const [clips, setClips] = useState(data);
    const [loaded, setLoaded] = useState(data);
    // Mỗi dòng khóa riêng: xong dòng này không mở khóa dòng khác còn đang chạy
    const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
    // Gắn lỗi với clip: thao tác dòng khác không xóa mất lỗi của dòng này
    const [error, setError] = useState<{ id: string; message: string } | null>(null);
    const [deleting, setDeleting] = useState<ClipSummary | null>(null);

    // Mỗi lần tải lại (quay lại trang, thử lại) thì lấy bản mới từ DB thay cho bản đã sửa tại chỗ
    if (data !== loaded) {
        setLoaded(data);
        setClips(data);
    }

    const run = async (clip: ClipSummary, action: () => Promise<void>, update: Update, message: string) => {
        setBusy((ids) => new Set(ids).add(clip.id));
        setError((current) => (current?.id === clip.id ? null : current));
        try {
            await action();
            // Hàm cập nhật: hai thao tác chạy song song trên hai dòng không ghi đè nhau
            setClips((list) => list && update(list));
        } catch {
            setError({ id: clip.id, message });
        } finally {
            setBusy((ids) => {
                const next = new Set(ids);
                next.delete(clip.id);
                return next;
            });
        }
    };

    const togglePublished = (clip: ClipSummary) =>
        run(
            clip,
            () => setClipPublished(clip.id, !clip.published),
            (list) => list.map((item) => (item.id === clip.id ? { ...item, published: !clip.published } : item)),
            'Không đổi được trạng thái clip. Vui lòng tải lại trang rồi thử lại.',
        );

    const confirmDelete = () => {
        const clip = deleting;
        setDeleting(null);
        if (!clip) return;
        void run(
            clip,
            () => deleteClip(clip.id),
            (list) => list.filter((item) => item.id !== clip.id),
            'Không xóa được clip. Vui lòng tải lại trang rồi thử lại.',
        );
    };

    return (
        <>
            <header className="flex flex-wrap justify-between items-end gap-4">
                <div className="flex flex-col gap-1">
                    <h1 className="font-bold text-main text-2xl tracking-tight">Quản trị clip luyện nghe</h1>
                    <p className="font-medium text-subText text-sm">
                        Clip phim/hoạt hình nhúng từ YouTube kèm lời thoại chạy theo thời gian và sub tiếng Việt.
                    </p>
                </div>
                <Link href="/exam-management/clips/new" className={cn(buttonVariants({ variant: 'primary', size: 'sm' }), 'gap-2')}>
                    <LuPlus className="size-4" aria-hidden="true" />
                    Thêm clip
                </Link>
            </header>

            {error && (
                <Alert variant="destructive">
                    <AlertDescription>{error.message}</AlertDescription>
                </Alert>
            )}

            {failed && !clips ? (
                <LoadError message="Không tải được danh sách clip." onRetry={retry} />
            ) : !clips ? (
                <Skeleton className="rounded-xl w-full h-64" aria-label="Đang tải danh sách clip" />
            ) : (
                <div className="bg-white shadow-sm border border-sub2/30 rounded-xl overflow-hidden">
                    <Table>
                        <TableHeader className="bg-main">
                            <TableRow className="hover:bg-main border-sub2/30">
                                {['Clip', 'Trạng thái', 'Cập nhật'].map((column) => (
                                    <TableHead
                                        key={column}
                                        className="px-3 first:pl-5 h-11 font-bold text-white text-xs uppercase tracking-wider"
                                    >
                                        {column}
                                    </TableHead>
                                ))}
                                <TableHead className="px-3 pr-5 h-11 font-bold text-white text-xs text-right uppercase tracking-wider">
                                    Thao tác
                                </TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody className="text-xs">
                            {clips.length === 0 ? (
                                <TableRow className="hover:bg-transparent">
                                    <TableCell colSpan={4} className="py-12">
                                        <div className="flex flex-col items-center gap-2 text-center">
                                            <span className="flex justify-center items-center bg-sub1 rounded-full size-12 text-sub2">
                                                <LuInbox className="size-6" aria-hidden="true" />
                                            </span>
                                            <p className="font-semibold text-main text-sm">Chưa có clip nào</p>
                                            <p className="text-subText text-xs">Bấm “Thêm clip” để tạo clip đầu tiên.</p>
                                        </div>
                                    </TableCell>
                                </TableRow>
                            ) : (
                                clips.map((clip) => (
                                    <TableRow key={clip.id} className="hover:bg-sub1/50 border-sub2/20 transition-colors">
                                        <TableCell className="py-3 pr-3 pl-5 min-w-72 whitespace-normal">
                                            <div className="flex items-center gap-3">
                                                <span className="relative bg-main rounded-md w-24 aspect-video overflow-hidden shrink-0">
                                                    <Image
                                                        src={clipThumbnail(clip.youtube_id)}
                                                        alt=""
                                                        fill
                                                        unoptimized
                                                        className="object-cover"
                                                    />
                                                </span>
                                                <div className="flex flex-col gap-0.5 min-w-0">
                                                    <span className="font-semibold text-main text-sm">{clip.title}</span>
                                                    <span className="text-sub2">
                                                        {clip.category} · <span className="font-mono">{clip.youtube_id}</span>
                                                    </span>
                                                </div>
                                            </div>
                                        </TableCell>
                                        <TableCell className="px-3">
                                            <span
                                                className={cn(
                                                    'inline-flex items-center gap-1.5 px-2 py-1 rounded-md font-semibold text-[0.6875rem] tracking-wider',
                                                    clip.published ? 'bg-success/15 text-main' : 'bg-sub1 text-subText',
                                                )}
                                            >
                                                <span
                                                    className={cn('rounded-full size-1.5', clip.published ? 'bg-success' : 'bg-sub2')}
                                                    aria-hidden="true"
                                                />
                                                {clip.published ? 'Đã phát hành' : 'Bản nháp'}
                                            </span>
                                        </TableCell>
                                        <TableCell className="px-3 text-subText">{formatDate(clip.updated_at)}</TableCell>
                                        <TableCell className="px-3 pr-5">
                                            <div className="flex justify-end gap-2">
                                                <Link
                                                    href={`/listening/${clip.id}`}
                                                    className={ICON_ACTION_CLASS}
                                                    aria-label={`Xem thử ${clip.title}`}
                                                    title="Xem thử"
                                                >
                                                    <LuPlay className="size-4" aria-hidden="true" />
                                                </Link>
                                                <Link
                                                    href={`/exam-management/clips/${clip.id}`}
                                                    className={ICON_ACTION_CLASS}
                                                    aria-label={`Sửa ${clip.title}`}
                                                    title="Sửa"
                                                >
                                                    <LuPencil className="size-4" aria-hidden="true" />
                                                </Link>
                                                <button
                                                    type="button"
                                                    className={ICON_ACTION_CLASS}
                                                    disabled={busy.has(clip.id)}
                                                    onClick={() => togglePublished(clip)}
                                                    aria-label={`${clip.published ? 'Ẩn' : 'Phát hành'} ${clip.title}`}
                                                    title={clip.published ? 'Ẩn khỏi thư viện' : 'Phát hành'}
                                                >
                                                    {clip.published ? (
                                                        <LuEyeOff className="size-4" aria-hidden="true" />
                                                    ) : (
                                                        <LuEye className="size-4" aria-hidden="true" />
                                                    )}
                                                </button>
                                                <button
                                                    type="button"
                                                    className={cn(ICON_ACTION_CLASS, 'text-destructive')}
                                                    disabled={busy.has(clip.id)}
                                                    onClick={() => setDeleting(clip)}
                                                    aria-label={`Xóa ${clip.title}`}
                                                    title="Xóa"
                                                >
                                                    <LuTrash2 className="size-4" aria-hidden="true" />
                                                </button>
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                ))
                            )}
                        </TableBody>
                    </Table>
                </div>
            )}

            <AlertDialog open={deleting !== null} onOpenChange={(open) => !open && setDeleting(null)}>
                <AlertDialogContent className="gap-5 data-[size=default]:sm:max-w-md">
                    <AlertDialogHeader>
                        <AlertDialogMedia className="bg-destructive/10 text-destructive">
                            <LuTrash2 aria-hidden="true" />
                        </AlertDialogMedia>
                        <AlertDialogTitle className="font-bold text-main text-lg">Xóa clip này?</AlertDialogTitle>
                        <AlertDialogDescription className="text-subText">
                            Clip và toàn bộ lời thoại, sub tiếng Việt sẽ bị xóa vĩnh viễn. Hành động này không thể hoàn tác.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    {deleting && (
                        <p className="bg-sub1/60 px-4 py-3 rounded-lg font-semibold text-main text-xs">{deleting.title}</p>
                    )}
                    <AlertDialogFooter className="bg-sub1/40 border-sub2/20">
                        <AlertDialogCancel variant="third" size="md" className="bg-white">
                            Giữ lại
                        </AlertDialogCancel>
                        <AlertDialogAction
                            variant="third"
                            size="md"
                            onClick={confirmDelete}
                            className="bg-destructive hover:bg-destructive text-white"
                        >
                            Xóa clip
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </>
    );
}
