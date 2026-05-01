"use client";

import { useRouter } from "next/navigation";

export default function PaymentPage() {
  const router = useRouter();

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#fff7f5] to-white flex items-center justify-center px-6">

      <div className="bg-white shadow-xl rounded-2xl p-10 max-w-md w-full text-center">

        <h1 className="text-2xl font-bold text-[#7a1f1f] mb-4">
          Payment
        </h1>

        <p className="text-gray-600 mb-6">
          You are about to pay the empanelment assessment fee.
        </p>

        <div className="text-3xl font-bold text-[#7a1f1f] mb-6">
          ₹750
        </div>

        <button
          onClick={() => router.push("/test")}
          className="w-full px-6 py-3 bg-gradient-to-r from-[#7a1f1f] to-[#d94c4c] text-white rounded-xl font-semibold shadow-lg hover:scale-105 transition"
        >
          Proceed to Pay
        </button>

        <button
          onClick={() => router.back()}
          className="mt-4 text-sm text-gray-500 hover:text-[#7a1f1f]"
        >
          ← Back
        </button>

      </div>
    </div>
  );
}