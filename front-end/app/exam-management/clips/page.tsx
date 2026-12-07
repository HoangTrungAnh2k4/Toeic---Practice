import type { Metadata } from 'next';
import ClipCategoryManager from './_components/ClipCategoryManager';
import ClipList from './_components/ClipList';

export const metadata: Metadata = {
    title: 'Quản trị clip | Toeco',
};

export default function ClipManagementPage() {
    return (
        <main className="flex flex-col gap-6 mx-auto w-full min-w-0 max-w-360">
            <ClipList />
            <ClipCategoryManager />
        </main>
    );
}
