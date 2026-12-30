"use client";

import React, { useEffect, Suspense } from 'react';
import ChatSystem from '@/components/Social/Chats/ChatSystem';

function MessagesContent() {
  useEffect(() => {
    window.dispatchEvent(new CustomEvent('clear_temp_notifications'));
  }, []);

  return (
    <div
      className="fixed inset-0 flex flex-col overflow-hidden bg-[#09090b] text-white"
      style={{ top: 'var(--nav-height-top, 60px)', bottom: 'var(--nav-height-bottom, 76px)' }}
    >
      <div className="flex h-full w-full flex-1 flex-col overflow-hidden px-2 py-2 sm:px-4 sm:py-3">
        <ChatSystem />
      </div>
    </div>
  );
}

export default function MessagesPage() {
  return (
    <Suspense fallback={<div className="fixed inset-0 bg-[#09090b]" />}>
      <MessagesContent />
    </Suspense>
  );
}
