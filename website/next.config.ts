import type { NextConfig } from "next";
import path from "node:path";

// On GitHub Pages the site lives at /<repo-name>/, so the deploy workflow sets this.
const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "";

const nextConfig: NextConfig = {
  output: "export", // plain HTML files: free hosting on GitHub Pages
  basePath,
  trailingSlash: true,
  images: { unoptimized: true },
  turbopack: {
    root: path.resolve(__dirname), // the launcher folder above has its own Tailwind 3 setup
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
