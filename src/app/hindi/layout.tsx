import type { Metadata } from 'next';
import { buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Hindi Dub',
  description:
    'Watch Hindi dubbed anime series and movies with fast streaming servers and multi-audio switching.',
  path: '/hindi',
});

export default function HindiLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
