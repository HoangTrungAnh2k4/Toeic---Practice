'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { LuPlus, LuTrash2, LuX } from 'react-icons/lu';
import { z } from 'zod';
import FormField from '@/app/exam-management/new/_components/FormField';
import { LoadError } from '@/components/load-error';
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
import Button from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useAsync } from '@/hooks/use-async';
import { type CategoryError, createCategory, deleteCategory, listCategories } from '@/lib/listening/clips';

const schema = z.object({
    // NFC: DB rejects decomposed Vietnamese, so normalize what admins paste
    name: z
        .string()
        .trim()
        .min(1, 'Nhập tên thể loại')
        .max(50, 'Tối đa 50 ký tự')
        .transform((name) => name.normalize('NFC')),
});

type Input = z.input<typeof schema>;
type Values = z.output<typeof schema>;

const MESSAGES: Record<CategoryError, string> = {
    duplicate: 'Thể loại này đã có (không phân biệt hoa/thường).',
    missing: 'Thể loại này không còn nữa, có thể đã bị xóa ở tab khác. Tải lại trang để cập nhật.',
    in_use: 'Còn clip thuộc thể loại này: đổi thể loại cho các clip đó trước rồi xóa.',
    failed: 'Không lưu được. Kiểm tra kết nối hoặc phiên đăng nhập rồi thử lại.',
};

const messageOf = (error: unknown) => MESSAGES[(error as Error).message as CategoryError] ?? MESSAGES.failed;

const loadCategories = () => listCategories();

export default function ClipCategoryManager() {
    const { data, failed, retry } = useAsync(loadCategories);
    const [categories, setCategories] = useState(data);
    const [loaded, setLoaded] = useState(data);
    const [confirming, setConfirming] = useState<string | null>(null);
    const [deleting, setDeleting] = useState(false);
    const [error, setError] = useState('');
    const {
        register,
        handleSubmit,
        reset,
        formState: { errors, isSubmitting },
    } = useForm<Input, unknown, Values>({ resolver: zodResolver(schema), defaultValues: { name: '' } });

    if (data !== loaded) {
        setLoaded(data);
        setCategories(data);
    }

    const onSubmit = async ({ name }: Values) => {
        setError('');
        try {
            await createCategory(name);
            setCategories((list) => list && [...list, name]);
            reset();
        } catch (err) {
            setError(messageOf(err));
        }
    };

    const confirmDelete = async () => {
        const name = confirming;
        setConfirming(null);
        if (!name) return;
        setError('');
        setDeleting(true);
        try {
            await deleteCategory(name);
            setCategories((list) => list && list.filter((item) => item !== name));
        } catch (err) {
            setError(messageOf(err));
        } finally {
            setDeleting(false);
        }
    };

    return (
        <section
            className="flex flex-col gap-4 bg-card shadow-sm p-5 border border-sub2/30 rounded-xl"
            aria-labelledby="clip-categories"
        >
            <div className="flex flex-col gap-1">
                <h2 id="clip-categories" className="font-semibold text-main">
                    Thể loại
                </h2>
                <p className="font-medium text-subText text-sm">
                    Học viên lọc clip theo các thể loại này. Chỉ xóa được thể loại chưa có clip nào.
                </p>
            </div>

            {failed && !categories ? (
                <LoadError message="Không tải được thể loại." onRetry={retry} />
            ) : !categories ? (
                <Skeleton className="rounded-lg w-full h-8" aria-label="Đang tải thể loại" />
            ) : categories.length === 0 ? (
                <p className="text-subText text-xs">Chưa có thể loại nào.</p>
            ) : (
                <ul className="flex flex-wrap gap-2">
                    {categories.map((name) => (
                        <li
                            key={name}
                            className="inline-flex items-center gap-1 bg-sub1 py-1 pr-1 pl-2.5 rounded-md font-semibold text-[0.6875rem] text-main tracking-wider"
                        >
                            {name}
                            <button
                                type="button"
                                onClick={() => setConfirming(name)}
                                disabled={deleting}
                                aria-label={`Xóa thể loại ${name}`}
                                className="inline-flex justify-center items-center hover:bg-white rounded size-5 text-destructive cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                                <LuX className="size-3.5" aria-hidden="true" />
                            </button>
                        </li>
                    ))}
                </ul>
            )}

            <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex items-start gap-2 max-w-md">
                <div className="flex-1">
                    <FormField label="Tên thể loại mới" hideLabel error={errors.name?.message}>
                        {(control) => <Input {...control} {...register('name')} placeholder="VD: TED Talk" />}
                    </FormField>
                </div>
                <Button type="submit" variant="secondary" size="sm" className="gap-2 shrink-0" disabled={isSubmitting}>
                    <LuPlus className="size-4" aria-hidden="true" />
                    Thêm
                </Button>
            </form>

            {error && (
                <p role="alert" className="font-medium text-destructive text-xs">
                    {error}
                </p>
            )}

            <AlertDialog open={confirming !== null} onOpenChange={(open) => !open && setConfirming(null)}>
                <AlertDialogContent className="gap-5 data-[size=default]:sm:max-w-md">
                    <AlertDialogHeader>
                        <AlertDialogMedia className="bg-destructive/10 text-destructive">
                            <LuTrash2 aria-hidden="true" />
                        </AlertDialogMedia>
                        <AlertDialogTitle className="font-bold text-main text-lg">Xóa thể loại này?</AlertDialogTitle>
                        <AlertDialogDescription className="text-subText">
                            Tab thể loại sẽ biến mất khỏi trang luyện nghe. Tạo lại sau thì thể loại xếp cuối danh sách.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    {confirming && (
                        <p className="bg-sub1/60 px-4 py-3 rounded-lg font-semibold text-main text-xs">{confirming}</p>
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
                            Xóa thể loại
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </section>
    );
}
