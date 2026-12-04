import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 타입 오류는 `npm run typecheck`로 따로 확인합니다.
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;
