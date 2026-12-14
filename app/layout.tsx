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
  icons: { icon: [{ url: "/Samanjasya%20-%20Final%20Logo.png", type: "image/png" }], apple: "/Samanjasya%20-%20Final%20Logo.png" },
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
