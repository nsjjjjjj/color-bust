import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: "/audio/:path*.mp3",
        headers: [
          { key: "Content-Type", value: "audio/mpeg" },
          { key: "Cache-Control", value: "public, max-age=3600" },
        ],
      },
      {
        source: "/audio/:path*.m4a",
        headers: [
          { key: "Content-Type", value: "audio/mp4" },
          { key: "Cache-Control", value: "public, max-age=3600" },
        ],
      },
    ];
  },
};

export default nextConfig;
