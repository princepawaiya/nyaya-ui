"use client";

import { useRouter } from "next/navigation";
import Navbar from "@/components/Navbar";

export default function LegalFramework() {
  const router = useRouter();

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#fff7f5] via-white to-[#f5e9e9] text-[#3b1f1f] font-sans">

      <Navbar />

      <div className="max-w-7xl mx-auto px-6 py-16 flex gap-12">

        {/* 🔹 SIDEBAR (DESKTOP) */}
        <aside className="hidden lg:block w-64 sticky top-24 h-fit">
          <div className="text-sm space-y-4">
            <p className="text-gray-500 uppercase tracking-wider text-xs">
              Framework
            </p>

            <a href="#statutory" className="block hover:text-[#7a1f1f]">Statutory Compliance</a>
            <a href="#governance" className="block hover:text-[#7a1f1f]">Governance</a>
            <a href="#academic" className="block hover:text-[#7a1f1f]">Academic Collaboration</a>
            <a href="#justice" className="block hover:text-[#7a1f1f]">Natural Justice</a>
            <a href="#rules" className="block hover:text-[#7a1f1f]">Institutional Rules</a>
            <a href="#odr" className="block hover:text-[#7a1f1f]">ODR Compliance</a>
            <a href="#confidentiality" className="block hover:text-[#7a1f1f]">Confidentiality</a>
            <a href="#quality" className="block hover:text-[#7a1f1f]">Quality Control</a>
          </div>
        </aside>

        {/* 🔹 MAIN CONTENT */}
        <div className="flex-1 max-w-4xl">

          {/* 🔙 BACK + DOWNLOAD */}
          <div className="flex justify-between items-center mb-10">
            <button
              onClick={() => router.back()}
              className="text-sm text-[#7a1f1f] font-medium hover:underline"
            >
              ← Back
            </button>

            {/* 🔹 DOWNLOAD BUTTON */}
            <a
              href="/rules.pdf" // 👉 replace with actual file
              target="_blank"
              className="text-sm px-4 py-2 border border-[#7a1f1f] text-[#7a1f1f] rounded-lg hover:bg-[#7a1f1f] hover:text-white transition"
            >
              Download Rules PDF
            </a>
          </div>

          {/* 🔹 TITLE */}
          <h1 className="text-4xl md:text-5xl font-bold text-[#7a1f1f]">
            Legal & Institutional Framework
          </h1>

          <p className="mt-6 text-lg text-gray-600 leading-relaxed">
            Nyaya Mandal operates within a legally compliant,
            institutionally governed, and technology-enabled arbitration framework
            designed to ensure <strong>neutrality, enforceability, and procedural integrity</strong>.
          </p>

          {/* 🔹 BADGE STRIP */}
          <div className="mt-6 flex flex-wrap gap-3 text-sm">
            <span className="px-4 py-2 bg-[#f3e5e5] rounded-full">
              Arbitration Act Compliant
            </span>
            <span className="px-4 py-2 bg-[#f3e5e5] rounded-full">
              ODR Enabled
            </span>
            <span className="px-4 py-2 bg-[#f3e5e5] rounded-full">
              Institutionally Governed
            </span>
          </div>

          {/* 🔹 CONTENT */}
          <div className="space-y-12 mt-12">

            <div id="statutory" className="border-l-4 border-[#7a1f1f] pl-6">
              <h2 className="text-xl font-semibold text-[#7a1f1f]">
                Statutory Compliance
              </h2>
              <p className="mt-3 text-gray-700">
                Proceedings are conducted in accordance with the Arbitration and
                Conciliation Act, 1996, including amendments and judicial precedents.
              </p>
            </div>

            <div id="governance" className="border-l-4 border-[#7a1f1f] pl-6">
              <h2 className="text-xl font-semibold text-[#7a1f1f]">
                Institutional Governance Structure
              </h2>
              <p className="mt-3 text-gray-700">
                Structured governance ensures accountability, independence, and
                consistency in arbitral processes.
              </p>
            </div>

            <div id="academic" className="border-l-4 border-[#7a1f1f] pl-6">
              <h2 className="text-xl font-semibold text-[#7a1f1f]">
                Academic & Institutional Collaboration
              </h2>
              <p className="mt-3 text-gray-700">
                Collaboration with NLU Delhi Foundation enhances legal rigor,
                governance standards, and policy alignment.
              </p>
            </div>

            <div id="justice" className="border-l-4 border-[#7a1f1f] pl-6">
              <h2 className="text-xl font-semibold text-[#7a1f1f]">
                Principles of Natural Justice
              </h2>
              <p className="mt-3 text-gray-700">
                Ensures fairness, neutrality, and equal opportunity to all parties.
              </p>
            </div>

            <div id="rules" className="border-l-4 border-[#7a1f1f] pl-6">
              <h2 className="text-xl font-semibold text-[#7a1f1f]">
                Institutional Rules & Procedures
              </h2>
              <p className="mt-3 text-gray-700">
                Structured rules govern appointments, timelines, hearings, and fees.
              </p>
            </div>

            <div id="odr" className="border-l-4 border-[#7a1f1f] pl-6">
              <h2 className="text-xl font-semibold text-[#7a1f1f]">
                ODR & Digital Compliance
              </h2>
              <p className="mt-3 text-gray-700">
                Includes e-filing, virtual hearings, and automated workflows aligned
                with modern ODR standards.
              </p>
            </div>

            <div id="confidentiality" className="border-l-4 border-[#7a1f1f] pl-6">
              <h2 className="text-xl font-semibold text-[#7a1f1f]">
                Confidentiality & Data Protection
              </h2>
              <p className="mt-3 text-gray-700">
                Secure systems ensure confidentiality, data protection, and controlled access.
              </p>
            </div>

            <div id="quality" className="border-l-4 border-[#7a1f1f] pl-6">
              <h2 className="text-xl font-semibold text-[#7a1f1f]">
                Quality Control & Oversight
              </h2>
              <p className="mt-3 text-gray-700">
                Performance monitoring and institutional review ensure high standards.
              </p>
            </div>

          </div>

          {/* FOOTNOTE */}
          <div className="mt-16 p-6 bg-[#faf3f3] border rounded-xl text-sm text-gray-600">
            Nyaya Mandal reserves the right to update institutional rules and
            procedures in alignment with evolving legal frameworks and best practices.
          </div>

        </div>
      </div>
    </div>
  );
}