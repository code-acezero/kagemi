import type { Metadata } from 'next';
import { buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Dramas',
  description:
    'Stream Korean, Chinese, Japanese, and global drama series in HD with subtitles and dubbed options.',
  path: '/drama',
});

export default function DramaLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
