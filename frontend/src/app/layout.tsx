import type { Metadata } from "next";
import { Inter } from "next/font/google";
import Snowfall from "@/components/Snowfall";
import "./globals.css";

const inter = Inter({ subsets: ["latin", "vietnamese"], display: "swap" });

export const metadata: Metadata = {
  title: "TalentFlow — Quản trị Hồ sơ & Vòng đời Hợp đồng",
  description: "GTS Việt Nam • Hệ thống Quản trị Nhân sự Doanh nghiệp",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi" className={inter.className} suppressHydrationWarning>
      <body className="min-h-screen antialiased bg-slate-50 text-slate-900 transition-colors duration-200">
        <Snowfall />
        {children}
      </body>
    </html>
  );
}
