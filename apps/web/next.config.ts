import type { NextConfig } from "next";

const parsedBuildCpus = Number(process.env.NEXT_BUILD_CPUS);

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  reactStrictMode: true,
  ...(Number.isInteger(parsedBuildCpus) && parsedBuildCpus > 0
    ? { experimental: { cpus: parsedBuildCpus } }
    : {}),
};

export default nextConfig;
