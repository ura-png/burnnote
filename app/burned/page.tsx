'use client';

import React, { useEffect } from 'react';
import { motion } from 'framer-motion';
import BurnAnimation from '@/components/BurnAnimation';

export default function BurnedPage() {
  // Ensure no residual keys remain in sessionStorage on /burned
  useEffect(() => {
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < sessionStorage.length; i++) {
        const k = sessionStorage.key(i);
        if (k && (k.startsWith('burnnote_key_') || k === 'burnnote_created_payload')) {
          keysToRemove.push(k);
        }
      }
      keysToRemove.forEach((k) => sessionStorage.removeItem(k));
    } catch {}
  }, []);

  return (
    <div className="max-w-3xl mx-auto py-6">
      <motion.div
        initial={{ opacity: 0, scale: 0.985 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.35 }}
        className="astrix-card rounded-2xl border border-[#FF2E54]/25 overflow-hidden shadow-2xl"
      >
        <BurnAnimation />
      </motion.div>
    </div>
  );
}
