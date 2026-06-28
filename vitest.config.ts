import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    // *.manual.test.ts 是依赖本地真实音频 + 本地模型服务的手动验证 harness，不进 CI。
    // 手动运行：PCM_PATH=xxx.f32 npx vitest run realaudio.manual（需 preview server 提供模型）。
    exclude: ['**/node_modules/**', '**/*.manual.test.ts'],
  },
});
