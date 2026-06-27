import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// GitHub Pages 把站点托管在 https://<user>.github.io/<repo>/ 这种子路径下，
// 所以构建时需要把 base 设成 "/<repo>/"。本地 dev 用根路径 "/"。
// 通过环境变量 BASE_PATH 覆盖（CI 里自动注入仓库名），默认 "/"。
const base = process.env.BASE_PATH ?? '/';

// basic-pitch pulls in @tensorflow/tfjs 3.x. Pre-bundling it keeps Vite's
// optimizer from choking on the duplicate backend registrations.
export default defineConfig({
  base,
  plugins: [react()],
  optimizeDeps: {
    include: ['@tensorflow/tfjs', '@spotify/basic-pitch'],
  },
  server: {
    host: true, // expose on LAN so an iPhone on the same Wi-Fi can open it
  },
});
