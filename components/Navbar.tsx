"use client";

import { useRouter, usePathname } from "next/navigation";
import Link from "next/link";

export default function Navbar() {
  const router = useRouter();
  const pathname = usePathname();

  const isActive = (path: string) => pathname === path;

  return (
    <header className="w-full border-b bg-white/95 backdrop-blur sticky top-0 z-50 shadow-sm">
      <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between">

        {/* LEFT: BRAND */}
        <div
          onClick={() => router.push("/")}
          className="flex items-center gap-3 cursor-pointer"
        >
          <img src="/nyaya-mandal-logo.png" className="h-10 object-contain" />
          <div>
            <h1 className="font-bold text-[#7a1f1f] text-lg tracking-wide">
              NYAYA MANDAL
            </h1>
            <p className="text-xs text-gray-500">
              Arbitration • Mediation • ODR
            </p>
          </div>
        </div>

        {/* CENTER: NAV LINKS */}
        <nav className="hidden md:flex items-center gap-8 text-sm font-medium">

          <button
            onClick={() => router.push("/")}
            className={`transition ${
              isActive("/") ? "text-[#7a1f1f] font-semibold" : "text-gray-600 hover:text-[#7a1f1f]"
            }`}
          >
            Home
          </button>

          <button
            onClick={() => router.push("/why-nyaya-mandal")}
            className={`transition ${
              isActive("/why-nyaya-mandal") ? "text-[#7a1f1f] font-semibold" : "text-gray-600 hover:text-[#7a1f1f]"
            }`}
          >
            Why Nyaya Mandal
          </button>

          <button
            onClick={() => router.push("/legal-framework")}
            className={`transition ${
              isActive("/legal-framework") ? "text-[#7a1f1f] font-semibold" : "text-gray-600 hover:text-[#7a1f1f]"
            }`}
          >
            Legal Framework
          </button>

          <button
            onClick={() => router.push("/eligibility")}
            className={`transition ${
              isActive("/eligibility") ? "text-[#7a1f1f] font-semibold" : "text-gray-600 hover:text-[#7a1f1f]"
            }`}
          >
            Eligibility
          </button>

          <a
            href="/rules.pdf"
            target="_blank"
            className="text-gray-600 hover:text-[#7a1f1f]"
          >
            View Empanelment Rules
          </a>

          <a
            href="/adr-odr-rules-2026.pdf"
            target="_blank"
            className="text-gray-600 hover:text-[#7a1f1f]"
          >
            ADR ODR Rules 2026
          </a>

        </nav>
      </div>
    </header>
  );
}