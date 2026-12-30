import React from 'react';
import type { Metadata } from 'next';
import Settings from '@/components/Settings/Settings';
import './settings-m3.css';
import { buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Settings',
  description: 'Customize playback, audio, appearance, and account preferences on Kagemi.',
  path: '/settings',
  noIndex: true,
});

export default function SettingsPage() {
  return <Settings />;
}