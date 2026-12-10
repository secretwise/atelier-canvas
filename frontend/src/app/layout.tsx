import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Atelier Canvas",
  description: "Collaborative infinite canvas built with Go and Next.js."
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru" className="dark" suppressHydrationWarning>
      <body className="min-h-screen antialiased selection:bg-[#007AFF]/20">
        {children}
      </body>
    </html>
  );
}
