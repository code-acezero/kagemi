"use client";

import { motion, useReducedMotion } from "framer-motion";
import { usePathname } from "next/navigation";

export default function PageTransition({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const prefersReduced = useReducedMotion();

  const isMaster = pathname?.startsWith('/master');
  const isLanding = pathname === '/';
  const isShortsWatch = pathname?.startsWith('/shorts/watch');

  // Ultra-snappy GPU-composited route glide (no heavy scale/drop delay)
  return (
    <motion.div
      key={pathname}
      initial={prefersReduced ? false : { opacity: 0.92, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: prefersReduced ? 0 : 0.16,
        ease: [0.22, 1, 0.36, 1],
      }}
      className={`page-transition-wrapper min-h-screen w-full ${(isMaster || isLanding || isShortsWatch) ? '!p-0 !pt-0 !pb-0' : 'page-safe-area'}`}
    >
      {children}
    </motion.div>
  );
}
