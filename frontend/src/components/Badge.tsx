import React from 'react';

type BadgeTone = 'slate' | 'amber' | 'red' | 'emerald' | 'sky' | 'indigo';

const TONES: Record<BadgeTone, { bg: string; text: string }> = {
  slate: { bg: '#f1f5f9', text: '#475569' },
  amber: { bg: '#fffbeb', text: '#b45309' },
  red: { bg: '#fef2f2', text: '#dc2626' },
  emerald: { bg: '#f0fdf4', text: '#166534' },
  sky: { bg: '#f0f9ff', text: '#0369a1' },
  indigo: { bg: '#eef2ff', text: '#4338ca' },
};

export function Badge({ children, tone = 'slate' }: { children: React.ReactNode; tone?: BadgeTone }) {
  const c = TONES[tone] || TONES.slate;
  return (
    <span style={{
      background: c.bg, color: c.text, padding: '2px 8px', borderRadius: 9999,
      fontSize: 11, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 3,
    }}>
      {children}
    </span>
  );
}
