'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type ChangeEvent, useState } from 'react';
import { type Control, Controller, useFieldArray, useForm, useWatch } from 'react-hook-form';
import { LuFileUp, LuSave, LuTrash2 } from 'react-icons/lu';
import FormField from '@/app/exam-management/new/_components/FormField';
import { ClipPlayer } from '@/components/listening/clip-player';
import { Alert, AlertDescription } from '@/components/ui/alert';
import Button, { buttonVariants } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { saveClip } from '@/lib/listening/clips';
import { formatMs } from '@/lib/listening/player';
import { attachVi, countLong, MAX_WORDS, parseSrt, splitLines, youtubeId } from '@/lib/listening/srt';
import { cn } from '@/lib/utils';
import { type ClipFormValues, clipSchema } from '../_lib/clipSchema';

const CARD = 'flex flex-col gap-4 bg-card shadow-sm p-5 border border-sub2/30 rounded-xl';
const FILE_INPUT =
    'text-subText text-xs file:mr-3 file:bg-sub1 file:px-3 file:py-1.5 file:border-0 file:rounded-md file:font-semibold file:text-main file:cursor-pointer';

interface ClipEditorProps {
    id: string | null;
    defaultValues: ClipFormValues;
    categories: string[];
}

/** Own component: typing in the lines table re-renders only the preview, not the whole form and table. */
function ClipPreview({ control }: { control: Control<ClipFormValues> }) {
    const videoId = youtubeId(useWatch({ control, name: 'youtube' }) ?? '');
    const lines = useWatch({ control, name: 'lines' });
    if (!videoId || lines.length === 0) return null;
    return (
        <section className={CARD} aria-labelledby="clip-preview">
            <h2 id="clip-preview" className="font-semibold text-main">
                Xem thử
            </h2>
            <ClipPlayer key={`${videoId}-${lines[0].s}`} youtubeId={videoId} lines={lines} />
        </section>
    );
}

export default function ClipEditor({ id, defaultValues, categories }: ClipEditorProps) {
    const categoryItems = categories.map((name) => ({ value: name, label: name }));
    const router = useRouter();
    const {
        register,
        control,
        handleSubmit,
        getValues,
        formState: { errors, isSubmitting },
    } = useForm<ClipFormValues>({ resolver: zodResolver(clipSchema), defaultValues });
    const { fields, replace, remove } = useFieldArray({ control, name: 'lines' });
    const [enSrt, setEnSrt] = useState('');
    const [viSrt, setViSrt] = useState('');
    const [importNotice, setImportNotice] = useState<{ ok: boolean; text: string } | null>(null);
    const [saveError, setSaveError] = useState('');

    const linesError = errors.lines?.message ?? errors.lines?.root?.message;

    const readFile = (setter: (text: string) => void) => async (event: ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        // Nội dung đã nằm trong ô dán; xóa lựa chọn để chọn lại cùng file vẫn đọc được
        event.target.value = '';
        if (file) setter(await file.text());
    };

    /**
     * Có sub Anh: thay toàn bộ câu (ghép sub Việt nếu có). Chỉ có sub Việt: ghép vào các câu hiện có.
     * Nhập xong thì xóa ô dán để bấm nhầm lần nữa không đè mất chỗ đã sửa tay.
     */
    const importSubs = () => {
        const vi = parseSrt(viSrt);
        const toValues = (items: ReturnType<typeof attachVi>) => items.map((line) => ({ ...line, vi: line.vi ?? '' }));

        // Không nhập gì cả: nhập phần Anh rồi xóa ô dán sẽ làm mất sub Việt dán sai mà không ai biết
        if (viSrt.trim() && vi.length === 0) {
            setImportNotice({ ok: false, text: 'Không đọc được câu nào từ sub tiếng Việt. Kiểm tra lại định dạng .srt.' });
            return;
        }

        if (enSrt.trim()) {
            const en = parseSrt(enSrt);
            if (en.length === 0) {
                setImportNotice({ ok: false, text: 'Không đọc được câu nào từ sub tiếng Anh. Kiểm tra lại định dạng .srt.' });
                return;
            }
            // Cắt sau khi ghép sub Việt để câu Anh và câu Việt được cắt cùng chỗ
            const lines = splitLines(attachVi(en, vi));
            const merged = toValues(lines);
            replace(merged);
            setEnSrt('');
            setViSrt('');
            const viCount = merged.filter((line) => line.vi).length;
            const long = countLong(lines);
            setImportNotice({
                ok: true,
                text: `Đã nhập ${merged.length} câu${vi.length > 0 ? `, ghép được sub Việt cho ${viCount} câu` : ''}.${long > 0 ? ` Còn ${long} câu dài hơn ${MAX_WORDS} từ, tách tay giúp.` : ''}`,
            });
            return;
        }

        const current = getValues('lines');
        if (vi.length === 0 || current.length === 0) {
            setImportNotice({ ok: false, text: 'Dán hoặc chọn file sub tiếng Anh trước; sub Việt sẽ ghép theo thời gian.' });
            return;
        }
        const merged = toValues(attachVi(current, vi));
        replace(merged);
        setViSrt('');
        setImportNotice({ ok: true, text: `Đã ghép sub Việt cho ${merged.filter((line) => line.vi).length} câu.` });
    };

    const onSubmit = async (values: ClipFormValues) => {
        setSaveError('');
        try {
            await saveClip(id, {
                title: values.title,
                category: values.category,
                youtube_id: youtubeId(values.youtube)!,
                published: values.published,
                lines: values.lines,
            });
            router.push('/exam-management/clips');
        } catch {
            setSaveError('Không lưu được clip. Kiểm tra kết nối hoặc phiên đăng nhập rồi thử lại.');
        }
    };

    return (
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-6">
            <h1 className="font-bold text-main text-2xl tracking-tight">{id ? 'Sửa clip' : 'Thêm clip'}</h1>

            <section className={CARD} aria-labelledby="clip-info">
                <h2 id="clip-info" className="font-semibold text-main">
                    Thông tin clip
                </h2>
                <div className="gap-4 grid md:grid-cols-2">
                    <FormField label="Tiêu đề" required error={errors.title?.message}>
                        {(control) => <Input {...control} {...register('title')} placeholder="Kung Fu Panda: Bí mật món súp" />}
                    </FormField>
                    <FormField
                        label="Thể loại"
                        required
                        description="Thêm/xóa thể loại ở trang danh sách clip."
                        error={errors.category?.message}
                    >
                        {(fieldControl) => (
                            <Controller
                                control={control}
                                name="category"
                                render={({ field }) => (
                                    <Select
                                        items={categoryItems}
                                        value={field.value || null}
                                        onValueChange={(next) => next && field.onChange(next)}
                                    >
                                        <SelectTrigger {...fieldControl} className="bg-white w-full data-[size=default]:h-10">
                                            <SelectValue placeholder="Chọn thể loại" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {categoryItems.map((item) => (
                                                <SelectItem key={item.value} value={item.value}>
                                                    {item.label}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                )}
                            />
                        )}
                    </FormField>
                    <FormField
                        label="Link YouTube"
                        required
                        description="Nên dùng clip từ kênh chính chủ (hãng phim) để tránh bị gỡ."
                        error={errors.youtube?.message}
                    >
                        {(control) => (
                            <Input
                                {...control}
                                {...register('youtube')}
                                placeholder="https://www.youtube.com/watch?v=..."
                                inputMode="url"
                            />
                        )}
                    </FormField>
                </div>
                <Controller
                    control={control}
                    name="published"
                    render={({ field }) => (
                        <label className="flex items-center gap-2 w-fit font-medium text-main text-sm cursor-pointer">
                            <Checkbox checked={field.value} onCheckedChange={(checked) => field.onChange(checked)} />
                            Phát hành (học viên thấy clip trong thư viện)
                        </label>
                    )}
                />
            </section>

            <section className={CARD} aria-labelledby="clip-import">
                <div className="flex flex-col gap-1">
                    <h2 id="clip-import" className="font-semibold text-main">
                        Nhập phụ đề
                    </h2>
                    <p className="font-medium text-subText text-sm">
                        Dán nội dung hoặc chọn file .srt / .vtt. Thời gian trong sub phải khớp với video YouTube. Có sub Anh thì
                        thay toàn bộ câu hiện có; chỉ có sub Việt thì ghép vào các câu hiện có theo thời gian.
                    </p>
                </div>
                <div className="gap-4 grid md:grid-cols-2">
                    <FormField label="Sub tiếng Anh">
                        {(control) => (
                            <div className="flex flex-col gap-2">
                                <Textarea
                                    {...control}
                                    value={enSrt}
                                    onChange={(event) => setEnSrt(event.target.value)}
                                    rows={8}
                                    className="font-mono text-xs"
                                    placeholder={'1\n00:00:01,000 --> 00:00:03,500\nI don\'t know, Dad.'}
                                />
                                <input
                                    type="file"
                                    accept=".srt,.vtt,text/plain"
                                    aria-label="Chọn file sub tiếng Anh"
                                    className={FILE_INPUT}
                                    onChange={readFile(setEnSrt)}
                                />
                            </div>
                        )}
                    </FormField>
                    <FormField label="Sub tiếng Việt (không bắt buộc)">
                        {(control) => (
                            <div className="flex flex-col gap-2">
                                <Textarea
                                    {...control}
                                    value={viSrt}
                                    onChange={(event) => setViSrt(event.target.value)}
                                    rows={8}
                                    className="font-mono text-xs"
                                    placeholder={'1\n00:00:01,000 --> 00:00:03,500\nCon không biết nữa, bố à.'}
                                />
                                <input
                                    type="file"
                                    accept=".srt,.vtt,text/plain"
                                    aria-label="Chọn file sub tiếng Việt"
                                    className={FILE_INPUT}
                                    onChange={readFile(setViSrt)}
                                />
                            </div>
                        )}
                    </FormField>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                    <Button type="button" variant="secondary" size="sm" className="gap-2" onClick={importSubs}>
                        <LuFileUp className="size-4" aria-hidden="true" />
                        Nhập phụ đề
                    </Button>
                    {importNotice && (
                        <p
                            role="status"
                            className={cn('font-medium text-xs', importNotice.ok ? 'text-main' : 'text-destructive')}
                        >
                            {importNotice.text}
                        </p>
                    )}
                </div>
            </section>

            <ClipPreview control={control} />

            <section className={CARD} aria-labelledby="clip-lines">
                <div className="flex flex-col gap-1">
                    <h2 id="clip-lines" className="font-semibold text-main">
                        Lời thoại ({fields.length} câu)
                    </h2>
                    <p className="font-medium text-subText text-sm">Sửa chính tả, dịch lại hoặc xóa câu thừa (tiếng nhạc, tên kênh...).</p>
                </div>
                {linesError && (
                    <p role="alert" className="font-medium text-destructive text-xs">
                        {linesError}
                    </p>
                )}
                {fields.length > 0 && (
                    <div className="border border-sub2/30 rounded-lg max-h-[70vh] overflow-auto">
                        <Table>
                            <TableHeader className="top-0 z-10 sticky bg-main">
                                <TableRow className="hover:bg-main">
                                    {['#', 'Thời gian', 'Tiếng Anh', 'Tiếng Việt', ''].map((column, i) => (
                                        <TableHead
                                            key={i}
                                            className="px-3 h-10 font-bold text-white text-xs uppercase tracking-wider"
                                        >
                                            {column}
                                        </TableHead>
                                    ))}
                                </TableRow>
                            </TableHeader>
                            <TableBody className="text-xs">
                                {fields.map((field, i) => (
                                    <TableRow key={field.id} className="border-sub2/20 align-top">
                                        <TableCell className="px-3 py-2 text-subText">{i + 1}</TableCell>
                                        <TableCell className="px-3 py-2 font-mono text-subText">
                                            {formatMs(field.s)}–{formatMs(field.e)}
                                        </TableCell>
                                        <TableCell className="px-3 py-2 min-w-64">
                                            <Input
                                                {...register(`lines.${i}.text`)}
                                                aria-label={`Câu ${i + 1} tiếng Anh`}
                                                aria-invalid={Boolean(errors.lines?.[i]?.text)}
                                            />
                                            {errors.lines?.[i]?.text && (
                                                <p className="mt-1 text-destructive">{errors.lines[i]?.text?.message}</p>
                                            )}
                                        </TableCell>
                                        <TableCell className="px-3 py-2 min-w-64">
                                            <Input
                                                {...register(`lines.${i}.vi`)}
                                                aria-label={`Câu ${i + 1} tiếng Việt`}
                                                aria-invalid={Boolean(errors.lines?.[i]?.vi)}
                                            />
                                            {errors.lines?.[i]?.vi && (
                                                <p className="mt-1 text-destructive">{errors.lines[i]?.vi?.message}</p>
                                            )}
                                        </TableCell>
                                        <TableCell className="px-3 py-2">
                                            <button
                                                type="button"
                                                onClick={() => remove(i)}
                                                aria-label={`Xóa câu ${i + 1}`}
                                                className="inline-flex justify-center items-center hover:bg-sub1 border border-sub2/30 rounded-lg size-8 text-destructive cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                            >
                                                <LuTrash2 className="size-4" aria-hidden="true" />
                                            </button>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </div>
                )}
            </section>

            {saveError && (
                <Alert variant="destructive">
                    <AlertDescription>{saveError}</AlertDescription>
                </Alert>
            )}

            <div className="flex justify-end gap-3">
                <Link href="/exam-management/clips" className={cn(buttonVariants({ variant: 'third', size: 'md' }), 'bg-white')}>
                    Hủy
                </Link>
                <Button type="submit" variant="primary" size="md" className="gap-2" disabled={isSubmitting}>
                    <LuSave className="size-4" aria-hidden="true" />
                    {isSubmitting ? 'Đang lưu...' : 'Lưu clip'}
                </Button>
            </div>
        </form>
    );
}
