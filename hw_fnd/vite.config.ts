import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // 프론트·백엔드·에이전트가 저장소 루트의 .env 하나를 같이 쓴다 (VITE_ 로 시작하는 값만 브라우저로 나간다)
  envDir: '..',
  optimizeDeps: {
    exclude: ['maplibre-gl'],
  },
  server: {
    // 개발 중에는 /api 요청을 Spring Boot(8080)로 넘겨 CORS 없이 붙는다
    proxy: {
      '/api': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
      // AI 연결(docs/ai-access.md) — 꺼져 있으면 백엔드가 404 를 준다
      '/.well-known/oauth-': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
    },
  },
})
