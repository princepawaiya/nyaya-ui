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
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5">
        <div className="flex flex-wrap items-center justify-center gap-6 sm:gap-10"><img src="/NLUD-Logo.png" alt="National Law University Delhi" className="h-20 w-24 object-contain" /><Link href="/" className="block text-center"><img src="/Samanjasya%20-%20Final%20Logo.png" alt="Samanjasya ODR" className="mx-auto h-28 max-w-full object-contain mb-3" />
          <span className="block text-xl sm:text-2xl font-bold tracking-wide text-[#102b40]">SAMANJASYA ODR</span>
          <span className="block text-sm text-[#102b40]">Arbitration, Mediation &amp; ODR Council</span>
          <span className="block mt-2 text-xs text-gray-700">In collaboration with National Law University, Delhi</span>
          <span className="block text-xs text-gray-700">Incubated under the aegis of NLU Delhi Foundation</span>
        </Link><img src="/NLUD-Foundation-Logo.jpg" alt="NLU Delhi Foundation" className="h-20 w-24 object-contain" /></div>
        <nav aria-label="Main navigation" className="mt-5 flex flex-wrap justify-center gap-x-6 gap-y-3 text-sm font-medium">
          {links.map(({href,label}) => (
            <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined} className={pathname === href ? "text-[#102b40] font-bold underline underline-offset-4" : "text-gray-700 hover:text-[#102b40]"}>{label}</Link>
          ))}
        </nav>
      </div>
    </header>
  );
}
