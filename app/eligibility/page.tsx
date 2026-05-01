"use client";

import { useRouter } from "next/navigation";
import Navbar from "@/components/Navbar";

export default function Eligibility() {
  const router = useRouter();

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#fff7f5] via-white to-[#f5e9e9] text-[#3b1f1f] font-sans">
      <Navbar />

      <div className="max-w-7xl mx-auto px-6 py-16 flex gap-12">
        {/* SIDEBAR */}
        <aside className="hidden lg:block w-64 sticky top-24 h-fit">
          <div className="text-sm space-y-4">
            <p className="text-gray-500 uppercase tracking-wider text-xs">
              Eligibility Rules
            </p>
            <a href="#objective" className="block hover:text-[#7a1f1f]">Objective</a>
            <a href="#eligibility" className="block hover:text-[#7a1f1f]">Eligibility</a>
            <a href="#standards" className="block hover:text-[#7a1f1f]">General Standards</a>
            <a href="#assessment" className="block hover:text-[#7a1f1f]">Assessment</a>
            <a href="#screening" className="block hover:text-[#7a1f1f]">Screening</a>
            <a href="#classification" className="block hover:text-[#7a1f1f]">Classification</a>
            <a href="#review" className="block hover:text-[#7a1f1f]">Review</a>
            <a href="#authority" className="block hover:text-[#7a1f1f]">Authority</a>
          </div>
        </aside>

        {/* MAIN */}
        <div className="flex-1 max-w-4xl">
          <div className="flex justify-between items-center mb-10">
            <button
              onClick={() => router.back()}
              className="text-sm text-[#7a1f1f] font-medium hover:underline"
            >
              ← Back
            </button>

            <a
              href="/rules.pdf"
              target="_blank"
              className="text-sm px-4 py-2 border border-[#7a1f1f] text-[#7a1f1f] rounded-lg hover:bg-[#7a1f1f] hover:text-white transition"
            >
              Download Empanelment Rules
            </a>
          </div>

          <p className="text-xs uppercase tracking-widest text-gray-500 mb-3">
            Nyaya Mandal Empanelment Rules, 2026
          </p>

          <h1 className="text-4xl md:text-5xl font-bold text-[#7a1f1f]">
            Eligibility & Empanelment Criteria
          </h1>

          <p className="mt-6 text-lg text-gray-600 leading-relaxed">
            These eligibility and empanelment criteria govern the selection of Arbitrators
            for Nyaya Mandal, an institutional arbitration and online dispute
            resolution platform. The process is designed to ensure professional competence,
            independence, neutrality, consistency of proceedings, and alignment with
            statutory and institutional requirements.
          </p>

          <div className="mt-6 flex flex-wrap gap-3 text-sm">
            <span className="px-4 py-2 bg-[#f3e5e5] rounded-full">
              Assessment-Based Empanelment
            </span>
            <span className="px-4 py-2 bg-[#f3e5e5] rounded-full">
              Neutrality & Independence
            </span>
            <span className="px-4 py-2 bg-[#f3e5e5] rounded-full">
              ODR-Ready Arbitrators
            </span>
          </div>

          <div className="space-y-12 mt-12">
            <div id="objective" className="border-l-4 border-[#7a1f1f] pl-6">
              <h2 className="text-xl font-semibold text-[#7a1f1f]">
                Objective of Empanelment
              </h2>
              <p className="mt-3 text-gray-700 leading-relaxed">
                The empanelment process is intended to create a credible panel of
                Arbitrators capable of conducting proceedings efficiently, independently,
                and in accordance with institutional standards. The objective is to ensure
                high professional competence, neutrality, consistency, and adherence to
                applicable arbitration and ODR requirements.
              </p>
            </div>

            <div id="eligibility" className="border-l-4 border-[#7a1f1f] pl-6">
              <h2 className="text-xl font-semibold text-[#7a1f1f]">
                Eligibility for Empanelment
              </h2>
              <p className="mt-3 text-gray-700 leading-relaxed">
                Applicants may be considered for empanelment if they possess relevant
                professional experience in law, dispute resolution, or allied fields.
                Eligible applicants may include advocates, chartered accountants, company
                secretaries, cost accountants, retired judicial officers, adjudicatory
                professionals, engineers, finance professionals, technology experts,
                academics, researchers, and foreign nationals with substantial arbitration
                experience.
              </p>
              <p className="mt-3 text-gray-700 leading-relaxed">
                Applicants must demonstrate adequate professional experience, familiarity
                with arbitration law and procedure, and the capacity to independently
                handle dispute adjudication.
              </p>
            </div>

            <div id="standards" className="border-l-4 border-[#7a1f1f] pl-6">
              <h2 className="text-xl font-semibold text-[#7a1f1f]">
                General Standards
              </h2>
              <p className="mt-3 text-gray-700 leading-relaxed">
                Every applicant must demonstrate integrity, fairness, professional
                reputation, independence, absence of conflict of interest, impartiality,
                confidentiality, and ethical conduct. Applicants should not have been
                convicted of offences involving moral turpitude or financial misconduct.
              </p>
              <p className="mt-3 text-gray-700 leading-relaxed">
                Applicants must also be capable of applying legal principles to disputes,
                conducting physical or virtual hearings, and preparing reasoned and
                enforceable arbitral awards.
              </p>
            </div>

            <div id="assessment" className="border-l-4 border-[#7a1f1f] pl-6">
              <h2 className="text-xl font-semibold text-[#7a1f1f]">
                Assessment Process
              </h2>
              <p className="mt-3 text-gray-700 leading-relaxed">
                Empanelment follows a structured assessment-based process. Applicants may
                be evaluated on academic qualifications, certifications, professional
                experience, domain expertise, arbitration exposure, institutional
                affiliations, prior empanelment, publications, research, and contributions
                to ADR.
              </p>
              <p className="mt-3 text-gray-700 leading-relaxed">
                Applicants are required to successfully complete an objective assessment,
                which may include arbitration law, institutional procedures, principles of
                natural justice, and dispute resolution frameworks. Failure to meet the
                prescribed qualifying criteria may result in non-empanelment.
              </p>
            </div>

            <div id="screening" className="border-l-4 border-[#7a1f1f] pl-6">
              <h2 className="text-xl font-semibold text-[#7a1f1f]">
                Screening & Evaluation
              </h2>
              <p className="mt-3 text-gray-700 leading-relaxed">
                Nyaya Mandal may constitute an internal Screening and Evaluation Committee
                to review applications, evaluate candidates based on defined criteria,
                conduct interviews or interactions where required, and recommend suitable
                candidates for empanelment.
              </p>
              <p className="mt-3 text-gray-700 leading-relaxed">
                Empanelment shall remain subject to final approval under the institutional
                framework of Nyaya Mandal.
              </p>
            </div>

            <div id="classification" className="border-l-4 border-[#7a1f1f] pl-6">
              <h2 className="text-xl font-semibold text-[#7a1f1f]">
                Empanelment & Classification
              </h2>
              <p className="mt-3 text-gray-700 leading-relaxed">
                Empanelled arbitrators may be classified into suitable categories,
                including Arbitrators with more than 15 years of professional experience
                and Arbitrators with less than 15 years of professional experience.
                Classification may depend on experience, expertise, assessment performance,
                and institutional requirements.
              </p>
            </div>

            <div id="review" className="border-l-4 border-[#7a1f1f] pl-6">
              <h2 className="text-xl font-semibold text-[#7a1f1f]">
                Feedback, Re-Evaluation & Removal
              </h2>
              <p className="mt-3 text-gray-700 leading-relaxed">
                Nyaya Mandal may implement a confidential feedback mechanism using inputs
                from parties, legal representatives, and institutional observations. Such
                feedback may be used for internal evaluation, quality control, and panel
                review.
              </p>
              <p className="mt-3 text-gray-700 leading-relaxed">
                The institution may periodically review empanelled arbitrators, reassess
                suitability, modify panel classification, or remove an arbitrator from the
                panel in cases of breach of ethical standards, persistent delay,
                inefficiency, conflict of interest, adverse feedback, or other conduct
                considered inappropriate.
              </p>
            </div>

            <div id="authority" className="border-l-4 border-[#7a1f1f] pl-6">
              <h2 className="text-xl font-semibold text-[#7a1f1f]">
                Governance & Authority of Revision
              </h2>
              <p className="mt-3 text-gray-700 leading-relaxed">
                The empanelment rules are administered under the institutional framework
                of Nyaya Mandal. The National Law University Delhi Foundation, in
                collaboration with Nyaya Mandal, shall provide academic and governance
                oversight, review and update the rules from time to time, and approve
                revisions, modifications, and institutional policies.
              </p>
            </div>
          </div>

          <div className="mt-16 p-6 bg-[#faf3f3] border rounded-xl text-sm text-gray-600 leading-relaxed">
            Empanelment does not confer any right to appointment. Appointments shall be
            made based on institutional requirements, the nature of disputes, and internal
            allocation mechanisms. Matters not expressly covered shall be determined by
            Nyaya Mandal in accordance with applicable law, institutional principles, and
            best practices in arbitration and ODR.
          </div>
        </div>
      </div>
    </div>
  );
}