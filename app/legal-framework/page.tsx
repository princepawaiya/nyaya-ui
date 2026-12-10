"use client";

import { useRouter } from "next/navigation";
import Navbar from "@/components/Navbar";

export default function LegalFramework() {
  const router = useRouter();

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#faf7ef] via-white to-[#f4ead5] text-[#102b40] font-sans">

      <Navbar />

      <div className="max-w-7xl mx-auto px-6 py-16 flex gap-12">

        {/* 🔹 SIDEBAR (DESKTOP) */}
        <aside className="hidden lg:block w-64 sticky top-24 h-fit">
          <div className="text-sm space-y-4">
            <p className="text-gray-500 uppercase tracking-wider text-xs">
              Framework
            </p>

            <a href="#statutory" className="block hover:text-[#102b40]">Statutory Compliance</a>
            <a href="#governance" className="block hover:text-[#102b40]">Governance</a>
            <a href="#academic" className="block hover:text-[#102b40]">Academic Collaboration</a>
            <a href="#justice" className="block hover:text-[#102b40]">Natural Justice</a>
            <a href="#rules" className="block hover:text-[#102b40]">Institutional Rules</a>
            <a href="#odr" className="block hover:text-[#102b40]">ODR Compliance</a>
            <a href="#confidentiality" className="block hover:text-[#102b40]">Confidentiality</a>
            <a href="#quality" className="block hover:text-[#102b40]">Quality Control</a>
          </div>
        </aside>

        {/* 🔹 MAIN CONTENT */}
        <div className="flex-1 max-w-4xl">

          {/* 🔙 BACK + DOWNLOAD */}
          <div className="flex justify-between items-center mb-10">
            <button
              onClick={() => router.back()}
              className="text-sm text-[#102b40] font-medium hover:underline"
            >
              ← Back
            </button>

            {/* 🔹 DOWNLOAD BUTTON */}
            <span className="text-sm text-gray-600">Revised Rules publication pending</span>
          </div>

          {/* 🔹 TITLE */}
          <h1 className="text-4xl md:text-5xl font-bold text-[#102b40]">
            Legal & Institutional Framework
          </h1>

          <p className="mt-6 text-lg text-gray-600 leading-relaxed">
            Samanjasya ODR operates within a legally compliant,
            institutionally governed, and technology-enabled arbitration framework
            designed to support <strong>neutrality, procedural integrity, and compliance with applicable law</strong>.
          </p>

          {/* 🔹 BADGE STRIP */}
          <div className="mt-6 flex flex-wrap gap-3 text-sm">
            <span className="px-4 py-2 bg-[#f4ead5] rounded-full">
              Arbitration Act Compliant
            </span>
            <span className="px-4 py-2 bg-[#f4ead5] rounded-full">
              ODR Enabled
            </span>
            <span className="px-4 py-2 bg-[#f4ead5] rounded-full">
              Institutionally Governed
            </span>
          </div>

          {/* 🔹 CONTENT */}
          <div className="space-y-12 mt-12">

            <div id="statutory" className="border-l-4 border-[#102b40] pl-6">
              <h2 className="text-xl font-semibold text-[#102b40]">
                Statutory Compliance
              </h2>
              <p className="mt-3 text-gray-700">
                Proceedings are conducted in accordance with the Arbitration and
                Conciliation Act, 1996, including amendments and judicial precedents.
              </p>
            </div>

            <div id="governance" className="border-l-4 border-[#102b40] pl-6">
              <h2 className="text-xl font-semibold text-[#102b40]">
                Institutional Governance Structure
              </h2>
              <p className="mt-3 text-gray-700">
                Structured governance ensures accountability, independence, and
                consistency in arbitral processes.
              </p>
            </div>

            <div id="academic" className="border-l-4 border-[#102b40] pl-6">
              <h2 className="text-xl font-semibold text-[#102b40]">
                Academic & Institutional Collaboration
              </h2>
              <p className="mt-3 text-gray-700">
                Collaboration with National Law University, Delhi and incubation under the aegis of NLU Delhi Foundation support legal rigor,
                governance standards, and policy alignment.
              </p>
            </div>

            <div id="justice" className="border-l-4 border-[#102b40] pl-6">
              <h2 className="text-xl font-semibold text-[#102b40]">
                Principles of Natural Justice
              </h2>
              <p className="mt-3 text-gray-700">
                Ensures fairness, neutrality, and equal opportunity to all parties.
              </p>
            </div>

            <div id="rules" className="border-l-4 border-[#102b40] pl-6">
              <h2 className="text-xl font-semibold text-[#102b40]">
                Institutional Rules & Procedures
              </h2>
              <p className="mt-3 text-gray-700">
                Structured rules govern appointments, timelines, hearings, and fees.
              </p>
            </div>

            <div id="odr" className="border-l-4 border-[#102b40] pl-6">
              <h2 className="text-xl font-semibold text-[#102b40]">
                ODR & Digital Compliance
              </h2>
              <p className="mt-3 text-gray-700">
                Includes e-filing, virtual hearings, and automated workflows aligned
                with modern ODR standards.
              </p>
            </div>

            <div id="confidentiality" className="border-l-4 border-[#102b40] pl-6">
              <h2 className="text-xl font-semibold text-[#102b40]">
                Confidentiality & Data Protection
              </h2>
              <p className="mt-3 text-gray-700">
                The institutional framework requires confidentiality, data protection, and controlled access.
              </p>
            </div>

            <div id="quality" className="border-l-4 border-[#102b40] pl-6">
              <h2 className="text-xl font-semibold text-[#102b40]">
                Quality Control & Oversight
              </h2>
              <p className="mt-3 text-gray-700">
                Performance monitoring and institutional review ensure high standards.
              </p>
            </div>

          </div>

          {/* FOOTNOTE */}
          <div className="mt-16 p-6 bg-[#faf7ef] border rounded-xl text-sm text-gray-600">
            Samanjasya ODR reserves the right to update institutional rules and
            procedures in alignment with evolving legal frameworks and best practices.
          </div>

        </div>
      </div>
    </div>
  );
}