"use client";
import Image from "next/image";
import {usePathname} from "next/navigation";
export default function InstitutionalBranding(){
 const path=usePathname();
 if((path.startsWith("/admin/")&&path!=="/admin/login"&&path!=="/admin/enroll")||path==="/admin")return null;
 return <div role="banner" aria-label="Institutional partners" className="bg-[#faf7ef] text-[#102b40] border-b border-[#d4b36e] px-3 py-2 print:hidden"><div className="mx-auto max-w-5xl grid grid-cols-3 items-center gap-2 text-center">
 <div className="flex flex-col items-center gap-1"><span className="text-[9px] sm:text-xs font-semibold">Incubated under the aegis of</span><Image src="/NLUD-Foundation-Logo.jpg" alt="NLU Delhi Foundation" width={96} height={68} unoptimized className="h-12 sm:h-16 w-auto max-w-full object-contain"/></div>
 <div className="flex flex-col items-center gap-1"><Image src="/Samanjasya%20-%20Final%20Logo.png" alt="Samanjasya ODR" width={180} height={82} unoptimized className="h-14 sm:h-20 w-auto max-w-full object-contain"/><span className="text-[10px] sm:text-xs font-semibold">Samanjasya ODR</span></div>
 <div className="flex flex-col items-center gap-1"><span className="text-[9px] sm:text-xs font-semibold">In collaboration with</span><Image src="/NLU-Delhi-Logo.jpg" alt="National Law University, Delhi" width={80} height={80} unoptimized className="h-12 sm:h-16 w-auto max-w-full object-contain"/></div>
 </div></div>;
}
