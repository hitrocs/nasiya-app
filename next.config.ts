import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Eski manzil (nasiya-app-wxeh.vercel.app) shu saytni proksi qilib ko'rsatadi: u yerdan ham server amallari ishlashi uchun
  experimental: {
    serverActions: { allowedOrigins: ["nasiya-app-wxeh.vercel.app", "nasiya-next.vercel.app"] },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
