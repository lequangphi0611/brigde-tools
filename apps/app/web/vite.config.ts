import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

/** Chunk của `pages.ts` mỗi tool mang tên `tool-<thư mục>-` (199): hợp đồng của e2e và của trần dung lượng. */
const chunkFileName = (chunk: { readonly facadeModuleId: string | null }): string => {
  const tool = /\/(?:tools|app)\/([^/]+)\/pages\.ts$/.exec(chunk.facadeModuleId ?? "")?.[1];
  return tool === undefined ? "assets/[name]-[hash].js" : `assets/tool-${tool}-[hash].js`;
};

export default defineConfig({
  plugins: [react()],
  // SharedWorker của luồng đẩy (052) là module worker: build ra file ES cùng origin (CSP `script-src 'self'`).
  worker: { format: "es" },
  server: { proxy: { "/api": "http://127.0.0.1:4317" } },
  build: {
    // Một file CSS cho cả app (199 D-7): thứ tự luật không phụ thuộc thứ tự người dùng mở tool.
    cssCodeSplit: false,
    rollupOptions: {
      output: { chunkFileNames: chunkFileName },
      // `features/<x>/index.ts` chỉ gồm `export … from` (test kiến trúc giữ). Thiếu dòng này thì `tool.ts` lấy hook badge qua index sẽ kéo
      // cả trang của feature về phần chung (199 D-2).
      treeshake: { moduleSideEffects: (id) => !/\/features\/[^/]+\/index\.ts$/.test(id) },
    },
  },
});
