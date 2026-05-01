import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { generateCertificate } from "@/lib/generateCertificate";

export async function POST(req: Request) {
  try {
    const body = await req.json();

    const { answers, applicationNumber, name } = body;

    if (!answers || !applicationNumber) {
      return NextResponse.json(
        { success: false, message: "Invalid request" },
        { status: 400 }
      );
    }

    // ✅ Correct answers
    const correctAnswers = [
      "Written",
      "Its own jurisdiction",
      "Sole arbitrator unless otherwise agreed",
      "Criminal offence",
      "Physically, virtually, or hybrid",
      "7 days",
      "45 days",
      "90 days",
      "30 days",
      "15 days",
      "Proceed ex parte",
      "Decide jurisdiction itself",
      "Decide based on necessity and fairness",
      "Disclose immediately",
      "Decide based on relevance and fairness",
      "Its discretion",
      "Grant interim measures",
      "Written",
      "Parties agree otherwise",
      "Final and binding",
    ];

    let score = 0;

    Object.entries(answers).forEach(([index, ans]) => {
      if (ans === correctAnswers[Number(index)]) score++;
    });

    // 📁 Locate folder
    const basePath = path.join(process.cwd(), "storage");

    const folderName = fs.readdirSync(basePath).find((f) =>
      f.startsWith(applicationNumber)
    );

    if (!folderName) {
      return NextResponse.json(
        { success: false, message: "User folder not found" },
        { status: 404 }
      );
    }

    const userFolderPath = path.join(basePath, folderName);

    // 🧾 Save result
    const resultData = {
      score,
      passed: score >= 16,
      completedAt: new Date().toISOString(),
    };

    fs.writeFileSync(
      path.join(userFolderPath, "test-result.json"),
      JSON.stringify(resultData, null, 2)
    );

    // 🎓 Certificate
    let certificateGenerated = false;

    if (score >= 16) {
      const pdfBytes = await generateCertificate({
        name,
        applicationNumber,
      });

      fs.writeFileSync(
        path.join(userFolderPath, "certificate.pdf"),
        pdfBytes
      );

      certificateGenerated = true;
    }

    return NextResponse.json({
      success: true,
      score,
      passed: score >= 16,
      certificateGenerated,
    });

  } catch (err: any) {
    console.error("TEST SUBMIT ERROR:", err);

    return NextResponse.json(
      { success: false, message: err?.message || "Server error" },
      { status: 500 }
    );
  }
}