"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

const QUESTIONS = [
  {
    question: "An arbitration agreement under Indian law must be:",
    options: ["Oral", "Written", "Registered", "Stamped only"],
    answer: "Written",
  },
  {
    question: "The arbitral tribunal has the power to decide:",
    options: ["Only facts", "Only law", "Its own jurisdiction", "Only procedure agreed by parties"],
    answer: "Its own jurisdiction",
  },
  {
    question: "Under the Rules, arbitration is generally conducted by:",
    options: ["Court-appointed judge", "Panel of 3 arbitrators only", "Sole arbitrator unless otherwise agreed", "Government officer"],
    answer: "Sole arbitrator unless otherwise agreed",
  },
  {
    question: "Which of the following is NOT arbitrable?",
    options: ["Loan recovery dispute", "Contractual dispute", "Criminal offence", "Service dispute"],
    answer: "Criminal offence",
  },
  {
    question: "Proceedings under the Rules may be conducted:",
    options: ["Only physically", "Only online", "Physically, virtually, or hybrid", "Only through courts"],
    answer: "Physically, virtually, or hybrid",
  },
  {
    question: "Respondent must file response within:",
    options: ["3 days", "7 days", "15 days", "30 days"],
    answer: "7 days",
  },
  {
    question: "Arbitral proceedings should ordinarily conclude within:",
    options: ["30 days", "45 days", "60 days", "6 months"],
    answer: "45 days",
  },
  {
    question: "Maximum extension allowed is:",
    options: ["60 days", "90 days", "120 days", "Unlimited"],
    answer: "90 days",
  },
  {
    question: "ODR proceedings ordinarily conclude within:",
    options: ["15 days", "30 days", "45 days", "60 days"],
    answer: "30 days",
  },
  {
    question: "Before arbitration, notice of dispute allows resolution period of:",
    options: ["7 days", "10 days", "15 days", "30 days"],
    answer: "15 days",
  },
  {
    question: "Respondent fails to appear despite proper notice. What should tribunal do?",
    options: ["Dismiss the case", "Wait indefinitely", "Proceed ex parte", "Refer to court"],
    answer: "Proceed ex parte",
  },
  {
    question: "Respondent challenges validity of arbitration clause. Tribunal should:",
    options: ["Stop proceedings", "Refer to court", "Decide jurisdiction itself", "Dismiss claim"],
    answer: "Decide jurisdiction itself",
  },
  {
    question: "A party requests oral hearing in a document-only ODR case. Tribunal should:",
    options: ["Reject automatically", "Allow only if both parties agree", "Decide based on necessity and fairness", "Always allow"],
    answer: "Decide based on necessity and fairness",
  },
  {
    question: "Arbitrator discovers a past indirect relationship with one party. What is correct action?",
    options: ["Ignore it", "Continue silently", "Disclose immediately", "Withdraw without informing"],
    answer: "Disclose immediately",
  },
  {
    question: "One party submits additional documents late. Tribunal should:",
    options: ["Reject automatically", "Accept always", "Decide based on relevance and fairness", "Refer to court"],
    answer: "Decide based on relevance and fairness",
  },
  {
    question: "Tribunal determines admissibility of evidence based on:",
    options: ["Strict CPC", "Strict Evidence Act", "Its discretion", "Party agreement only"],
    answer: "Its discretion",
  },
  {
    question: "Tribunal has power to:",
    options: ["Arrest parties", "Grant interim measures", "Enforce award", "File FIR"],
    answer: "Grant interim measures",
  },
  {
    question: "Arbitral award must be:",
    options: ["Oral", "Written", "Registered", "Court-approved"],
    answer: "Written",
  },
  {
    question: "Award must include reasons unless:",
    options: ["Tribunal refuses", "Court directs", "Parties agree otherwise", "Claim is small"],
    answer: "Parties agree otherwise",
  },
  {
    question: "Arbitral award is:",
    options: ["Advisory", "Non-binding", "Final and binding", "Valid only after court approval"],
    answer: "Final and binding",
  },
];

export default function TestPage() {

  const router = useRouter();
  const [timeLeft, setTimeLeft] = useState(20 * 60);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [resultData, setResultData] = useState(null);
  const [loading, setLoading] = useState(false);

  // TIMER
  useEffect(() => {
    if (timeLeft <= 0) return;

    const timer = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          handleSubmit();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, []);

  const formatTime = () => {
    const min = Math.floor(timeLeft / 60);
    const sec = timeLeft % 60;
    return `${min}:${sec < 10 ? "0" : ""}${sec}`;
  };

  const handleSelect = (qIndex: number, option: string) => {
    setAnswers((prev) => ({
      ...prev,
      [qIndex]: option,
    }));
  };

  const handleSubmit = async () => {

    if (Object.keys(answers).length < QUESTIONS.length) {
        const confirmPartial = window.confirm(
        "You have unanswered questions. Submit anyway?"
        );
        if (!confirmPartial) return;
    }

    try {
        setLoading(true);

        const applicationNumber = localStorage.getItem("applicationNumber");
        const form = JSON.parse(localStorage.getItem("empanelmentForm") || "{}");

        if (!applicationNumber) {
        alert("Session expired. Please re-apply.");
        router.push("/");
        return;
        }

        const name = `${form.firstName || ""} ${form.lastName || ""}`;

        const res = await fetch("/api/test/submit", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
        },
        body: JSON.stringify({
            answers,
            applicationNumber,
            name,
        }),
        });

        const data = await res.json();

        if (!data.success) {
        alert("Submission failed");
        return;
        }

        // ✅ STORE RESULT
        setResultData({
        ...data,
        applicationNumber,
        name,
        });

    } catch (err) {
        console.error(err);
        alert("Error submitting test");
    } finally {
        setLoading(false);
    }
    };

if (resultData) {
  const { score, passed, certificateGenerated, applicationNumber, name } = resultData;

  const status =
    score >= 16
      ? "Empanelled"
      : score >= 12
      ? "Conditional Empanelment"
      : "Not Qualified";

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-[#fff7f5] px-6">

      <div className="bg-white p-10 rounded-2xl shadow-xl text-center max-w-xl w-full">

        <h1 className="text-3xl font-bold text-[#7a1f1f] mb-4">
          Test Result
        </h1>

        <p className="text-lg mb-2">
          Score: <strong>{score}/20</strong>
        </p>

        <div
          className={`inline-block px-4 py-2 rounded-full text-white text-sm font-semibold mb-6
          ${
            status === "Empanelled"
              ? "bg-green-600"
              : status === "Conditional Empanelment"
              ? "bg-yellow-500"
              : "bg-red-600"
          }`}
        >
          {status}
        </div>

        {!passed && (

            <div className="mt-6 text-center space-y-4">

                <p className="text-gray-700 text-sm leading-relaxed">

                We appreciate your participation in the Nyaya Mandal Empanelment Assessment.

                </p>

                <p className="text-gray-600 text-sm leading-relaxed">

                At present, the minimum qualifying threshold has not been met.

                We encourage you to further develop your proficiency in arbitration law,

                institutional rules, and dispute resolution frameworks.

                </p>

                <p className="text-[#7a1f1f] font-medium text-sm">

                You may submit a fresh application after <strong>6 months</strong>.

                </p>

                <button

                onClick={() => router.push("/legal-framework")}

                className="mt-3 px-5 py-2 border border-[#7a1f1f] text-[#7a1f1f] rounded-lg text-sm"

                >

                Review Legal Framework

                </button>

            </div>

        )}

        {/* ✅ CERTIFICATE DOWNLOAD */}
        {certificateGenerated && (
          <button
            onClick={() => {
              window.open(
                `/api/test/download?applicationNumber=${applicationNumber}`,
                "_blank"
              );
            }}
            className="block w-full mb-4 px-6 py-3 bg-green-600 text-white rounded-xl font-semibold"
          >
            Download Certificate
          </button>
        )}

        <button
          onClick={() => router.push("/")}
          className="w-full px-6 py-3 border border-[#7a1f1f] text-[#7a1f1f] rounded-xl"
        >
          Back to Home
        </button>

      </div>

    </div>
  );
}

  return (
    <div className="min-h-screen bg-[#fff7f5] px-6 py-10">

      {/* HEADER */}
      <div className="max-w-4xl mx-auto mb-6 flex justify-between items-center">
        <h1 className="text-2xl font-bold text-[#7a1f1f]">
          Arbitrator Empanelment Test
        </h1>

        <div className="text-lg font-semibold text-red-600">
          ⏱ {formatTime()}
        </div>
      </div>

      {/* QUESTIONS */}
      <div className="max-w-4xl mx-auto space-y-6">
        {QUESTIONS.map((q, index) => (
          <div key={index} className="bg-white p-6 rounded-xl shadow border">
            <p className="font-medium mb-4">
              Q{index + 1}. {q.question}
            </p>

            <div className="space-y-2">
              {q.options.map((opt, i) => (
                <label key={i} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name={`q-${index}`}
                    checked={answers[index] === opt}
                    onChange={() => handleSelect(index, opt)}
                  />
                  {opt}
                </label>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* BUTTONS */}
      <div className="max-w-4xl mx-auto mt-10 text-center">

        <button
          onClick={() => {
            const confirmSubmit = window.confirm(
              "⚠️ Final Submission\n\nOnce submitted, you cannot retake the test.\n\nProceed?"
            );
            if (confirmSubmit) handleSubmit();
          }}
          className="px-8 py-3 bg-[#7a1f1f] text-white rounded-xl font-semibold shadow-lg"
        >
          Submit Test
        </button>
      </div>
    </div>
  );
}