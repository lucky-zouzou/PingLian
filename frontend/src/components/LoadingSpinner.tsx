import React from 'react';

const spinKeyframes = `
@keyframes lj-spin {
  0% { transform: rotate(0deg); }
  100% { transform: rotate(360deg); }
}
`;

// 注入 keyframes 到 document（只执行一次）
let injected = false;
function injectKeyframes() {
  if (injected || typeof document === 'undefined') return;
  const style = document.createElement('style');
  style.textContent = spinKeyframes;
  document.head.appendChild(style);
  injected = true;
}

/** 页面级加载动画：旋转圆环 + 文字，居中填满容器 */
export function LoadingSpinner({ text = '加载中...' }: { text?: string }) {
  injectKeyframes();
  return (
    <div style={{
      display: 'flex', flexDirection: 'column', alignItems: 'center',
      justifyContent: 'center',
      width: '100%', minHeight: '60vh',
    }}>
      <div style={{
        width: 36, height: 36,
        border: '3px solid #e2e8f0',
        borderTopColor: '#6366f1',
        borderRadius: '50%',
        animation: 'lj-spin 0.7s linear infinite',
      }} />
      <div style={{ marginTop: 14, fontSize: 13, color: '#94a3b8' }}>{text}</div>
    </div>
  );
}

/** 按钮内联加载：小号旋转圆环 + 文字 */
export function ButtonSpinner({ text = '处理中...' }: { text?: string }) {
  injectKeyframes();
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
      <span style={{
        display: 'inline-block', width: 14, height: 14,
        border: '2px solid rgba(255,255,255,0.3)',
        borderTopColor: '#fff',
        borderRadius: '50%',
        animation: 'lj-spin 0.6s linear infinite',
      }} />
      {text}
    </span>
  );
}

/** 简洁的小旋转器，无文字 */
export function MiniSpinner({ size = 14 }: { size?: number }) {
  injectKeyframes();
  return (
    <span style={{
      display: 'inline-block', width: size, height: size,
      border: '2px solid #e2e8f0',
      borderTopColor: '#6366f1',
      borderRadius: '50%',
      animation: 'lj-spin 0.7s linear infinite',
    }} />
  );
}
