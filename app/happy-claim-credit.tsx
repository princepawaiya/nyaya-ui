import Image from "next/image";
export default function HappyClaimCredit(){
 return <footer aria-label="Technology partner" className="mt-auto shrink-0 border-t border-[#d4b36e]/35 bg-white px-4 py-4 text-center print:hidden"><a href="https://www.happyclaim.in" target="_blank" rel="noopener noreferrer" className="inline-flex max-w-full flex-wrap items-center justify-center gap-x-2 gap-y-1 text-xs text-slate-600 hover:text-[#102b40]"><Image src="/happy-claim-logo.svg" alt="Happy Claim logo" width={38} height={24} unoptimized className="h-6 w-auto object-contain"/><span>Developed and powered by <span className="font-semibold">Happy Claim Pvt. Ltd.</span></span></a></footer>;
}
