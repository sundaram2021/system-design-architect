import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  outputFileTracingIncludes: { "/api/*": ["./.chatgpt-session-key"] },
  serverExternalPackages: ["@langchain/core"],
};

export default nextConfig;
