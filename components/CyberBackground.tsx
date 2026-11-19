'use client';

import React from 'react';

/**
 * Clean Astryx canvas backdrop — pure editorial surface without cyber grids or neon glows.
 */
export default function CyberBackground() {
  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none -z-10 bg-[var(--color-background-body)] transition-colors duration-200"
    />
  );
}
