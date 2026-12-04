import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "오토파일럿 · 자동화 운영 콘솔",
  description: "n8n 워크플로우 실행 감시, 장애 알림, 월간 운영 리포트",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">{children}</body>
    </html>
  );
}
