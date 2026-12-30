import React from 'react';
import { UserTitleBadge } from './UserTitleBadge';

interface RoleTitleBadgeProps {
  role?: string;
  adminTitle?: string;
  variant?: 'bracket' | 'badge' | 'text' | 'pill';
  className?: string;
  [key: string]: any;
}

export function RoleTitleBadge({ role, adminTitle, variant = 'pill', className = '' }: RoleTitleBadgeProps) {
  return (
    <UserTitleBadge
      user={{ role, admin_title: adminTitle }}
      variant={variant}
      className={className}
    />
  );
}
