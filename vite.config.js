import { statSync, readdirSync } from "node:fs";
import { randomUUID } from "node:crypto";
import pkg from "./package.json";
const buildId = randomUUID();
// A numeric build suffix also advances in stateless Docker builds.
const buildNumber = new Date().toISOString().replace(/\D/g, "").slice(2, 14);
import { VitePWA } from "vite-plugin-pwa";
export default {
  define: {
    __STUDIO_VERSION__: JSON.stringify(pkg.version + " · " + buildNumber),
    __MODEL_BYTES__: JSON.stringify({
      ...Object.fromEntries(
        [
          ...readdirSync("public").filter((f) =>
            /\.(task|onnx|tflite)$/.test(f),
          ),
          ...readdirSync("public/vision").map((f) => "vision/" + f),
        ].map((f) => ["/" + f, statSync("public/" + f).size]),
      ),
      runtime: statSync(
        "node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm",
      ).size,
    }),
  },
  build: { target: "safari15" },
  worker: { format: "es" },
  plugins: [
    {
      name: "studio-build",
      transformIndexHtml() {
        return [
          {
            tag: "meta",
            attrs: { name: "studio-build", content: buildId },
            injectTo: "head",
          },
        ];
      },
    },
    VitePWA({
      registerType: "autoUpdate",
      workbox: {
        navigateFallbackDenylist: [/[?&](?:studio-update|restart)=/],
        globIgnores: [
          "vision/**",
          "**/ffmpeg-core*.wasm",
          "**/node_modules/**",
          "sw.js",
          "workbox-*.js",
        ],
        runtimeCaching: [
          {
            urlPattern:
              /\/(?:vision\/.*|[^?]+\.(?:task|onnx|wasm|tflite))(?:\?.*)?$/,
            handler: "CacheFirst",
            options: {
              cacheName: "studio-models",
              cacheableResponse: { statuses: [200] },
            },
          },
        ],
        maximumFileSizeToCacheInBytes: 25000000,
        globPatterns: ["**/*.{js,mjs,html,css,woff2,jpg,svg,png}"],
      },
      manifest: {
        name: "StudioBN Photo Editor",
        short_name: "StudioBN",
        theme_color: "#18191c",
        background_color: "#101113",
        icons: [
          { src: "/studiobn-192.png", sizes: "192x192", type: "image/png" },
          { src: "/studiobn-512.png", sizes: "512x512", type: "image/png" },
        ],
      },
    }),
  ],
};
