import path from "node:path";
import { createRequire } from "node:module";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { viteSingleFile } from "vite-plugin-singlefile";

const require = createRequire(import.meta.url);
const { checkCodeForTernaries } = require("../scripts/check-no-ternary.cjs");
const { checkCodeForComplexConditionals } = require("../scripts/check-complex-conditionals.cjs");
const { checkCodeForPredicateRules } = require("../scripts/check-predicate-rules.cjs");

const CHECKED_EXTENSIONS = new Set([".js", ".jsx", ".mjs", ".cjs"]);

function isCheckedWorkspaceFile(id, clientSrcRoot, sharedRoot) {
    if (!id || id.startsWith("\0")) {
        return null;
    }
    const cleanId = id.split("?")[0];
    if (cleanId.includes("node_modules")) {
        return null;
    }
    const normalized = path.resolve(cleanId);
    if (!normalized.startsWith(clientSrcRoot) && !normalized.startsWith(sharedRoot)) {
        return null;
    }
    const ext = path.extname(normalized);
    if (!CHECKED_EXTENSIONS.has(ext)) {
        return null;
    }
    return normalized;
}

function codeQualityRulesPlugin() {
    const repoRoot = path.resolve(process.cwd(), "..");
    const clientSrcRoot = path.resolve(repoRoot, "client", "src") + path.sep;
    const sharedRoot = path.resolve(repoRoot, "shared") + path.sep;

    return {
        name: "facultyconnect-code-quality-rules",
        enforce: "pre",
        transform(code, id) {
            const normalized = isCheckedWorkspaceFile(id, clientSrcRoot, sharedRoot);
            if (!normalized) {
                return null;
            }
            const ternaryResult = checkCodeForTernaries(normalized, code);
            if (ternaryResult.violations.length > 0) {
                const first = ternaryResult.violations[0];
                this.error(`Ternary expression is forbidden at ${normalized}:${first.line}. Use explicit if/else or switch statements instead.`);
            }
            const complexResult = checkCodeForComplexConditionals(normalized, code);
            if (complexResult.violations.length > 0) {
                const first = complexResult.violations[0];
                this.error(`Complex conditional is forbidden at ${normalized}:${first.line}. Extract a named predicate function with guard clauses instead.`);
            }
            const predicateResult = checkCodeForPredicateRules(normalized, code);
            if (predicateResult.violations.length > 0) {
                const first = predicateResult.violations[0];
                this.error(`Predicate rule (${first.rule}) violated in ${first.predicate} at ${normalized}:${first.line}.`);
            }
            return null;
        },
    };
}

export default defineConfig(function ({ mode }) {
    const env = loadEnv(mode, process.cwd(), "");
    let clientPort = Number(env.VITE_CLIENT_PORT) || 3000;
    if (mode === "test") {
        clientPort = 3001;
    }
    const apiPrefix = env.VITE_API_PREFIX || "/api";
    const apiBaseUrl = env.VITE_API_BASE_URL || apiPrefix;
    let apiTarget = env.VITE_API_TARGET || "http://localhost:5000";
    if (mode === "test") {
        apiTarget = "http://localhost:5001";
    }

    if (mode === "static" || mode === "render") {
        let outDir = "dist-static";
        if (mode === "render") {
            outDir = "dist";
        }
        return {
            base: "./",
            plugins: [codeQualityRulesPlugin(), react(), viteSingleFile()],
            define: {
                // Allow hosted static builds to call the deployed API service.
                "import.meta.env.VITE_API_BASE_URL": JSON.stringify(apiBaseUrl),
            },
            // Keep generated cache outside the dependency directory, which may be read-only.
            cacheDir: ".vite",
            build: {
                outDir,
            },
        };
    }

    return {
        plugins: [codeQualityRulesPlugin(), react()],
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
