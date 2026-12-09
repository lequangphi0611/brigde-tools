import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // SharedWorker của luồng đẩy (052) là module worker: build ra file ES cùng origin (CSP `script-src 'self'`).
  worker: { format: "es" },
  server: { proxy: { "/api": "http://127.0.0.1:4317" } },
});
