"use client";

import { useRouter } from "next/navigation";
import Navbar from "@/components/Navbar";

export default function WhyNyayaMandal() {
  const router = useRouter();

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#fff7f5] via-white to-[#f5e9e9] text-[#3b1f1f] font-sans">

      {/* ✅ NAVBAR */}
      <Navbar />

      <div className="max-w-5xl mx-auto px-6 py-16">

        {/* 🔙 BACK BUTTON */}
        <button
          onClick={() => router.back()}
          className="mb-10 text-sm text-[#7a1f1f] font-medium hover:underline"
        >
          ← Back
        </button>

        {/* TITLE */}
        <h1 className="text-4xl md:text-5xl font-bold text-[#7a1f1f] mb-6">
          Why Nyaya Mandal
        </h1>

        {/* INTRO */}
        <p className="text-gray-600 mb-10 leading-relaxed text-lg">
          <strong>Nyaya Mandal </strong> is a next-generation institutional arbitration 
          and online dispute resolution (ODR) platform developed to address structural inefficiencies, 
          delays, and accessibility barriers in dispute resolution across India.
        </p>

        <p className="text-gray-600 mb-12 leading-relaxed">
          It combines <strong>institutional governance, legal rigor, and technology infrastructure</strong> 
          to deliver scalable, efficient, and transparent dispute resolution mechanisms—particularly 
          suited for high-volume and digitally driven dispute ecosystems.
        </p>

        {/* CONTENT */}
        <div className="space-y-10 text-gray-700">

          {/* 1 */}
          <div>
            <h2 className="text-xl font-semibold text-[#7a1f1f]">
              Institutional Arbitration Framework
            </h2>
            <p className="mt-3 leading-relaxed">
              Unlike ad-hoc arbitration, Nyaya Mandal operates within a structured institutional framework 
              that standardizes procedures, timelines, and case management practices. Institutional oversight 
              ensures consistency in adjudication, reduces procedural ambiguity, and strengthens enforceability 
              of arbitral outcomes.
            </p>
          </div>

          {/* 2 */}
          <div>
            <h2 className="text-xl font-semibold text-[#7a1f1f]">
              Technology-Driven ODR Infrastructure
            </h2>
            <p className="mt-3 leading-relaxed">
              The platform digitizes the entire lifecycle of dispute resolution—from initiation and document 
              submission to hearings and award delivery. Automated workflows, virtual hearings, and real-time 
              tracking significantly reduce delays and administrative inefficiencies.
            </p>
          </div>

          {/* 3 */}
          <div>
            <h2 className="text-xl font-semibold text-[#7a1f1f]">
              Built for High-Volume & Digital Disputes
            </h2>
            <p className="mt-3 leading-relaxed">
              Nyaya Mandal is specifically designed to handle bulk disputes such as MSME claims, consumer credit, 
              fintech defaults, and recovery matters. The platform enables consistent handling of large case 
              volumes without compromising procedural fairness.
            </p>
          </div>

          {/* 4 */}
          <div>
            <h2 className="text-xl font-semibold text-[#7a1f1f]">
              Access, Efficiency & Cost Reduction
            </h2>
            <p className="mt-3 leading-relaxed">
              By leveraging technology and institutional processes, Nyaya Mandal reduces costs, timelines, and 
              logistical barriers associated with traditional dispute resolution. This enables wider access 
              to justice for individuals, startups, and small businesses.
            </p>
          </div>

          {/* 5 */}
          <div>
            <h2 className="text-xl font-semibold text-[#7a1f1f]">
              Academic Collaboration & Institutional Credibility
            </h2>
            <p className="mt-3 leading-relaxed">
              The collaboration with the <strong>National Law University Delhi Foundation</strong> strengthens 
              the platform’s legal credibility, governance standards, and research integration. It ensures that 
              dispute resolution practices remain aligned with evolving jurisprudence and policy frameworks.
            </p>
          </div>

          {/* 6 */}
          <div>
            <h2 className="text-xl font-semibold text-[#7a1f1f]">
              Merit-Based Empanelment System
            </h2>
            <p className="mt-3 leading-relaxed">
              Arbitrators are empanelled through a structured evaluation process, including objective assessment 
              and verification of professional credentials. This ensures quality, neutrality, and competence 
              across the panel.
            </p>
          </div>

          {/* 7 */}
          <div>
            <h2 className="text-xl font-semibold text-[#7a1f1f]">
              Structured Case Allocation & Oversight
            </h2>
            <p className="mt-3 leading-relaxed">
              Cases are allocated through institutional mechanisms ensuring transparency, fairness, and 
              avoidance of bias. Performance monitoring and institutional oversight further enhance efficiency 
              and accountability.
            </p>
          </div>

          {/* 8 */}
          <div>
            <h2 className="text-xl font-semibold text-[#7a1f1f]">
              Integrated Professional & Research Ecosystem
            </h2>
            <p className="mt-3 leading-relaxed">
              Beyond dispute resolution, Nyaya Mandal functions as a broader ecosystem supporting arbitrators, 
              legal professionals, and researchers through training programs, academic engagement, and 
              policy-oriented initiatives.
            </p>
          </div>

          {/* 9 */}
          <div>
            <h2 className="text-xl font-semibold text-[#7a1f1f]">
              Designed for Scale
            </h2>
            <p className="mt-3 leading-relaxed">
              The platform is built to handle large-scale dispute resolution requirements, enabling management 
              of thousands of cases annually through automation and centralized systems—contributing to reducing 
              judicial backlog.
            </p>
          </div>

        </div>

      </div>
    </div>
  );
}