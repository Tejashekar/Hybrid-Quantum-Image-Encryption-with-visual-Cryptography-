import type { NextConfig } from "next";

// Where the Flask API lives. Override for deployment (e.g. an internal HTTPS
// origin behind your reverse proxy). Read when the server builds/starts.
const API_ORIGIN = (process.env.QCRYPT_API_ORIGIN || "http://localhost:5000").replace(/\/$/, "");

const nextConfig: NextConfig = {
  experimental: {
    proxyClientMaxBodySize: "25mb",
  },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "images.unsplash.com" },
      { protocol: "http", hostname: "localhost" },
    ],
  },
  async rewrites() {
    // /input is no longer proxied: the API never stores or serves uploaded originals.
    return [
      { source: "/api/:path*", destination: `${API_ORIGIN}/api/:path*` },
      { source: "/output/:path*", destination: `${API_ORIGIN}/output/:path*` },
    ];
  },
};

export default nextConfig;
