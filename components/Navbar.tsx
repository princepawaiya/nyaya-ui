"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
const links = [
  { href: "/", label: "Home" },
  { href: "/about", label: "About Us" },
  { href: "/why-nyaya-mandal", label: "Why Samanjasya ODR" },
  { href: "/legal-framework", label: "Legal Framework" },
  { href: "/eligibility", label: "Eligibility" },
  { href: "/#institutional-rules", label: "Rules & Governance" },
  { href: "/advisory-board", label: "Advisory Board" },
  { href: "/test", label: "Objective Test (Practice)" },
  { href: "/contact", label: "Contact Us" },
];
export default function Navbar({onNavigateHome}:{onNavigateHome?:(hash?:string)=>void} = {}) {
  const pathname = usePathname();
  return <header className="sam-navbar w-full">
    <nav aria-label="Main navigation" className="sam-navbar-list max-w-7xl mx-auto px-3 sm:px-6">
      {links.map(({href,label})=>onNavigateHome&&(href==="/"||href==="/#institutional-rules")?
        <button key={href} type="button" onClick={()=>onNavigateHome(href.includes("#")?"institutional-rules":undefined)}>{label}</button>:
        <Link key={href} href={href} aria-current={pathname===href?"page":undefined}>{label}</Link>)}
    </nav>
  </header>;
}
