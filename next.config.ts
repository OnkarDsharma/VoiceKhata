import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Fully client-side app (data lives in the browser), so Cache Components is not needed.
  // Cross-origin isolation lets the on-device speech models (ONNX Runtime WebAssembly)
  // use several CPU threads instead of one. "credentialless" keeps CDN/model fetches working.
  // the onboarding page is gone while everything is the demo; old links land on Home
  async redirects() {
    return [{ source: "/welcome", destination: "/", permanent: false }];
  },
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
        { key: "Cross-Origin-Embedder-Policy", value: "credentialless" },
      ],
    }];
  },
  turbopack: {
    root: __dirname,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
