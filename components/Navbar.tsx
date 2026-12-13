"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const links = [
  { href: "/", label: "Home" },
  { href: "/why-nyaya-mandal", label: "Why Samanjasya ODR" },
  { href: "/legal-framework", label: "Legal Framework" },
  { href: "/eligibility", label: "Eligibility" },
  { href: "/test", label: "Objective Test (Practice)" },
];

export default function Navbar() {
  const pathname = usePathname();
  return (
    <header className="w-full border-b border-[#c4a66a] bg-white shadow-sm">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3">
        <nav aria-label="Main navigation" className="flex flex-wrap justify-center gap-x-6 gap-y-3 text-sm font-medium">
          {links.map(({href,label}) => (
            <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined} className={pathname === href ? "text-[#102b40] font-bold underline underline-offset-4" : "text-gray-700 hover:text-[#102b40]"}>{label}</Link>
          ))}
        </nav>
      </div>
    </header>
  );
}
