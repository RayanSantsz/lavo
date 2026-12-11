import type { NextConfig } from "next";
import { buildSecurityHeaders } from "./lib/security-headers";

const securityHeaders = buildSecurityHeaders({
  production: process.env.NODE_ENV === "production",
});

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  experimental: {
    optimizePackageImports: ["lucide-react"],
    serverActions: {
      // Upload de foto aceita até 8 MB; multipart adiciona overhead.
      // O limite real de arquivo continua validado em uploadPhotoAction/saveUploadFile.
      bodySizeLimit: "9mb",
    },
  },
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
};

export default nextConfig;
