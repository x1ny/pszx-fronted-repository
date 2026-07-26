import { fileURLToPath, URL } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const proxyTarget = (
    env.VELA_PROXY_TARGET ?? "http://10.2.13.223:5212/api/v4/agent"
  ).replace(/\/+$/, "");

  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        "@": fileURLToPath(new URL("./src", import.meta.url)),
      },
      // SDK 以源码方式从 playground 外部引入时，强制所有源码使用同一份 React。
      dedupe: ["react", "react-dom"],
    },
    server: {
      proxy: {
        "/vela-api": {
          target: proxyTarget,
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/vela-api/, ""),
        },
      },
    },
  };
});
