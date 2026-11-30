import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath, URL } from "node:url";

const cspStyles = fileURLToPath(new URL("./src/lib/csp-styles.ts", import.meta.url));

/**
 * The server's CSP is `style-src 'self'`, so a library may not append inline
 * `<style>` tags. sonner does that once at import; this routes its stylesheet
 * through a constructed CSSStyleSheet instead (see `src/lib/csp-styles.ts`).
 */
function cspSafeSonner(): Plugin {
  return {
    name: "ravelon:csp-safe-sonner",
    enforce: "pre",
    transform(code, id) {
      if (!/[\\/]sonner[\\/]dist[\\/]index\.m?js$/.test(id)) return null;
      if (!code.includes("function __insertCSS(code) {")) return null;
      return {
        code: `import { adoptStyles as __ravelonAdoptStyles } from ${JSON.stringify(cspStyles)};\n${code.replace(
          "function __insertCSS(code) {",
          "function __insertCSS(code) { __ravelonAdoptStyles(code); return;",
        )}`,
        map: null,
      };
    },
  };
}

/**
 * The interface is served by the sync server itself, from the same origin, so
 * there is no API URL to bake in at build time and no CORS to configure. In
 * development Vite proxies the API to a local server instead.
 */
export default defineConfig({
  plugins: [react(), tailwindcss(), cspSafeSonner()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      // Used by Radix's scroll lock; the original appends inline <style> tags.
      "react-style-singleton": cspStyles,
    },
  },
  build: {
    // The server serves this directly; nothing else consumes it.
    outDir: "../server/public",
    emptyOutDir: true,
    sourcemap: false,
  },
  server: {
    port: 5174,
    proxy: {
      "/v1": {
        target: process.env.VITE_DEV_API ?? "http://127.0.0.1:4100",
        changeOrigin: true,
        ws: true,
      },
    },
  },
});
