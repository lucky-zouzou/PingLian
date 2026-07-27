import React from 'react';
import { CheckCircle2, Circle } from 'lucide-react';

export function StageTracker({ stages, currentIndex, overdue }: {
  stages: string[];
  currentIndex: number;
  overdue: boolean;
}) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', width: '100%', padding: '4px 0' }}>
      {stages.map((s, i) => {
        const done = i < currentIndex;
        const current = i === currentIndex;
        const isDelayedCurrent = current && overdue;
        return (
          <React.Fragment key={s}>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', flexShrink: 0, width: 70 }}>
              <div style={{
                width: 28, height: 28, borderRadius: '50%',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                border: `2px solid ${
                  done ? '#22c55e' :
                  current ? (isDelayedCurrent ? '#ef4444' : '#6366f1') :
                  '#e2e8f0'
                }`,
                background: done ? '#22c55e' : current ? (isDelayedCurrent ? '#fef2f2' : '#eef2ff') : '#fff',
              }}>
                {done ? <CheckCircle2 size={16} color="#fff" /> :
                  current ? <Circle size={14} color={isDelayedCurrent ? '#ef4444' : '#6366f1'} fill="currentColor" /> :
                  <Circle size={12} color="#cbd5e1" />}
              </div>
              <div style={{
                marginTop: 4, fontSize: 10, textAlign: 'center', lineHeight: 1.3,
                color: isDelayedCurrent ? '#ef4444' : current ? '#334155' : '#94a3b8',
                fontWeight: isDelayedCurrent ? 700 : current ? 500 : 400,
              }}>
                {s}
              </div>
            </div>
            {i < stages.length - 1 && (
              <div style={{
                flex: 1, height: 2, marginBottom: 18,
                background: i < currentIndex ? '#22c55e' : '#e2e8f0', minWidth: 16,
              }} />
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}
