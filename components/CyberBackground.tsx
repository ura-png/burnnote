'use client';

import React from 'react';

export default function CyberBackground() {
  return (
    <div className="fixed inset-0 pointer-events-none -z-10 overflow-hidden bg-[#090A0F]">
      {/* Astrix Subtle Cyber Grid */}
      <div
        className="absolute inset-0 bg-astrix-grid opacity-70"
        style={{
          maskImage: 'radial-gradient(ellipse 85% 65% at 50% 25%, #000 50%, transparent 100%)',
          WebkitMaskImage: 'radial-gradient(ellipse 85% 65% at 50% 25%, #000 50%, transparent 100%)',
        }}
      />

      {/* Top Cyber Cyan / Green Ambient Spotlight */}
      <div className="absolute -top-[22%] left-1/2 -translate-x-1/2 w-[1050px] h-[520px] bg-[radial-gradient(ellipse_at_center,_var(--tw-gradient-stops))] from-[#00F0FF]/12 via-[#00FF87]/6 to-transparent blur-3xl pointer-events-none" />

      {/* Bottom Right Cyber Mint Glow */}
      <div className="absolute -bottom-[20%] right-[10%] w-[640px] h-[380px] bg-[radial-gradient(ellipse_at_center,_var(--tw-gradient-stops))] from-[#00FF87]/8 via-[#00F0FF]/4 to-transparent blur-3xl pointer-events-none" />

      {/* Subtle Bottom Left Crimson Ember Accent */}
      <div className="absolute -bottom-[25%] left-[5%] w-[520px] h-[320px] bg-[radial-gradient(ellipse_at_center,_var(--tw-gradient-stops))] from-[#FF2E54]/6 via-transparent to-transparent blur-3xl pointer-events-none" />

      {/* Top Astrix Hairline Accent */}
      <div className="absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-transparent via-[#00F0FF]/40 to-transparent" />
    </div>
  );
}
