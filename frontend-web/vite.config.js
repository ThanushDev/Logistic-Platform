import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function resolveTarget(mode) {
  const env = loadEnv(mode, process.cwd(), "");
  const raw = (process.env.VITE_APP_TARGET || env.VITE_APP_TARGET || "agency")
    .trim()
    .toLowerCase();
  return raw === "admin" ? "admin" : "agency";
}

export default defineConfig(({ mode }) => {
  const target = resolveTarget(mode);
  const entryFile =
    target === "admin"
      ? path.resolve(__dirname, "src/admin/AdminApp.jsx")
      : path.resolve(__dirname, "src/agency/AgencyApp.jsx");

  const pageTitle =
    target === "admin"
      ? "LogiX Admin — Licence Console"
      : "LogiX Agency — Smart Transport Workspace";

  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        name: "logix-target-html",
        transformIndexHtml(html) {
          return html.replace(
            /<title>[\s\S]*?<\/title>/i,
            `<title>${pageTitle}</title>`
          );
        },
      },
    ],
    resolve: {
      alias: {
        "@app": entryFile,
      },
    },
    // The agency build is also loaded from file:// by the Electron desktop app,
    // so it must use relative asset paths. Hash routing is unaffected.
    base: target === "agency" ? "./" : "/",
    server: {
      port: 5173,
    },
    build: {
      outDir: "dist",
      emptyOutDir: true,
    },
  };
});
