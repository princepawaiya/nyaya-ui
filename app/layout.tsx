import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import InstitutionalBranding from "./institutional-branding";
import HappyClaimCredit from "./happy-claim-credit";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  icons: {
    icon: [
      { url: "/favicon.ico?v=3", type: "image/x-icon", sizes: "16x16 32x32 48x48" },
      { url: "/favicon-16x16.png?v=3", type: "image/png", sizes: "16x16" },
      { url: "/favicon-32x32.png?v=3", type: "image/png", sizes: "32x32" }
    ],
    shortcut: "/favicon.ico?v=3",
    apple: [{ url: "/apple-touch-icon.png?v=3", sizes: "180x180", type: "image/png" }]
  },
  title: "Arbitrator Empanelment | Samanjasya ODR",
  description: "Arbitrator empanelment at Samanjasya Arbitration, Mediation & ODR Council, in collaboration with National Law University, Delhi and incubated under the aegis of NLU Delhi Foundation.",
  openGraph: {
    title: "Arbitrator Empanelment | Samanjasya ODR",
    description: "Where Resolution Begins with Choice.",
    siteName: "Samanjasya ODR",
    type: "website",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col"><InstitutionalBranding/>{children}<HappyClaimCredit/></body>
    </html>
  );
}
