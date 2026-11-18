'use client';

import React from 'react';

export default function CyberBackground() {
  return (
    <div className="fixed inset-0 pointer-events-none -z-10 overflow-hidden bg-[#09090b]">
      {/* Subtle Developer Micro-Grid */}
      <div className="absolute inset-0 bg-developer-grid opacity-30" />

      {/* Top Ambient Linear Spotlight */}
      <div className="absolute -top-[25%] left-1/2 -translate-x-1/2 w-[1000px] h-[550px] bg-[radial-gradient(ellipse_at_center,_var(--tw-gradient-stops))] from-indigo-500/10 via-purple-500/5 to-transparent blur-3xl pointer-events-none" />

      {/* Subtle Mint Bottom Glow */}
      <div className="absolute -bottom-[20%] right-[15%] w-[600px] h-[350px] bg-[radial-gradient(ellipse_at_center,_var(--tw-gradient-stops))] from-emerald-500/5 via-transparent to-transparent blur-3xl pointer-events-none" />

      {/* Top Hairline Accent */}
      <div className="absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-transparent via-zinc-700/40 to-transparent" />
    </div>
  );
}
