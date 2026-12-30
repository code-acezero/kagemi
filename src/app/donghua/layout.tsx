import type { Metadata } from 'next';
import { buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Donghua',
  description:
    'Stream Chinese animation (donghua) series and movies with clean subtitles and fast HD servers.',
  path: '/donghua',
});

export default function DonghuaLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
