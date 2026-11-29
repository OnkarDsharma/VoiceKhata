import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Fully client-side app (data lives in the browser), so Cache Components is not needed.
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
