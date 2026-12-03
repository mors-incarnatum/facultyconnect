import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { viteSingleFile } from "vite-plugin-singlefile";

export default defineConfig(function ({ mode }) {
    const env = loadEnv(mode, process.cwd(), "");
    const clientPort = mode === "test"
        ? 3001
        : Number(env.VITE_CLIENT_PORT) || 3000;
    const apiPrefix = env.VITE_API_PREFIX || "/api";
    const apiBaseUrl = env.VITE_API_BASE_URL || apiPrefix;
    const apiTarget = mode === "test"
        ? "http://localhost:5001"
        : env.VITE_API_TARGET || "http://localhost:5000";

    if (mode === "static" || mode === "render") {
        return {
            base: "./",
            plugins: [react(), viteSingleFile()],
            define: {
                // Allow hosted static builds to call the deployed API service.
                "import.meta.env.VITE_API_BASE_URL": JSON.stringify(apiBaseUrl),
            },
            // Keep generated cache outside the dependency directory, which may be read-only.
            cacheDir: ".vite",
            build: {
                outDir: mode === "render"
                    ? "dist"
                    : "dist-static",
            },
        };
    }

    return {
        plugins: [react()],
        // Both the Vercel rewrite and the Render web service expose the API on this origin.
        ...(mode === "production" && {
            define: { "import.meta.env.VITE_API_BASE_URL": JSON.stringify("/api") },
        }),
        // Keep generated cache outside the dependency directory, which may be read-only.
        cacheDir: ".vite",
        server: {
            port: clientPort,
            strictPort: true,
            proxy: {
                [apiPrefix]: {
                    target: apiTarget,
                    changeOrigin: true,
                },
            },
        },
    };
});
