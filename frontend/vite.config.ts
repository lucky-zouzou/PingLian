import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    host: true,
  },
  build: {
    // 分 chunk 策略：将大依赖拆分为独立文件，利于浏览器缓存
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom', 'react-router-dom'],
          'vendor-charts': ['recharts'],
          'vendor-xlsx': ['xlsx'],
          'vendor-ui': ['lucide-react'],
        },
      },
    },
    // 提高 chunk 大小警告阈值（recharts 较大）
    chunkSizeWarningLimit: 800,
  },
});
