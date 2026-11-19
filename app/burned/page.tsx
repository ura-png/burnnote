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
    <div className="max-w-2xl mx-auto py-4">
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
        className="astryx-surface overflow-hidden"
      >
        <BurnAnimation />
      </motion.div>
    </div>
  );
}
