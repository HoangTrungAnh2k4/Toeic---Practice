import type { Metadata } from 'next';
import { CoachLoader } from './_components/CoachLoader';

export const metadata: Metadata = {
    title: 'Luyện nói với AI | Toeco',
    description: 'Luyện nói tiếng Anh với AI coach: trò chuyện, phỏng vấn thử, nhận xét và dịch từng câu ngay lập tức.',
};

export default function CoachPage() {
    return <CoachLoader />;
}
