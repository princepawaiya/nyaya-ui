import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { generateApplicationPDF } from "@/lib/generateApplicationPDF";

// 📌 Helper: Generate Application Number
function generateApplicationNumber() {
  const now = new Date();

  const year = now.getFullYear();
  const timestamp = Date.now().toString().slice(-6);

  return `NM-${year}-${timestamp}`;
}

export async function POST(req: Request) {
  try {
    const formData = await req.formData();

    const body: any = {};

    // extract text fields safely
    formData.forEach((value, key) => {
    if (typeof value === "string") {
        const trimmed = value.trim();

        if (
        trimmed.startsWith("{") ||
        trimmed.startsWith("[")
        ) {
        try {
            body[key] = JSON.parse(trimmed);
        } catch {
            body[key] = trimmed;
        }
        } else {
        body[key] = trimmed;
        }
    }
    });

    // ✅ Basic validation
    if (!body.firstName || !body.email || !body.phone) {
      return NextResponse.json(
        { success: false, message: "Missing required fields" },
        { status: 400 }
      );
    }

    // ✅ Generate Application Number
    const applicationNumber = generateApplicationNumber();

    // ✅ Folder name (clean)
    const applicantName = `${body.firstName}_${body.lastName || ""}`
      .replace(/[^a-zA-Z0-9_]/g, "")
      .replace(/\s+/g, "_");

    const folderName = `${applicationNumber}_${applicantName}`;

    // 📁 Base storage path
    const basePath = path.join(process.cwd(), "storage");

    // ✅ Ensure base folder exists
    if (!fs.existsSync(basePath)) {
      fs.mkdirSync(basePath);
    }

    // 📁 Applicant folder path
    const applicantPath = path.join(basePath, folderName);

    // 📁 Subfolders
    const documentsPath = path.join(applicantPath, "documents");
    const paymentPath = path.join(applicantPath, "payment");

    // ✅ Create folders
    fs.mkdirSync(documentsPath, { recursive: true });
    fs.mkdirSync(paymentPath, { recursive: true });

    // 🧾 Prepare application data
    const applicationData = {
      applicationNumber,
      submittedAt: new Date().toISOString(),
      ...body,
    };

    // ✅ Save JSON
    fs.writeFileSync(
      path.join(applicantPath, "application.json"),
      JSON.stringify(applicationData, null, 2)
    );

    // =========================
    // 📎 SAVE DOCUMENTS
    // =========================

    const fileFields = [
    "photograph",
    "cv",
    "certificates",
    "writingSample",
    "reference1",
    "reference2",
    ];

    for (const field of fileFields) {
    const file = formData.get(field);

    if (!file || typeof file === "string") continue;

    try {
        const buffer = Buffer.from(await file.arrayBuffer());

        const safeName =
        file.name?.replace(/[^a-zA-Z0-9.\-_]/g, "_") || `${field}.dat`;

        const filePath = path.join(
        documentsPath,
        `${field}-${Date.now()}-${safeName}`
        );

        fs.writeFileSync(filePath, buffer);
    } catch (err) {
        console.error(`File save error (${field}):`, err);
    }
    }

    // =========================
    // ✅ GENERATE APPLICATION PDF
    // =========================
    const pdfBytes = await generateApplicationPDF(applicationData);

    fs.writeFileSync(
      path.join(applicantPath, "application.pdf"),
      pdfBytes
    );

    // =========================
    // ✅ RESPONSE
    // =========================
    return NextResponse.json({
      success: true,
      applicationNumber,
    });

  } catch (error) {
    console.error("SUBMIT ERROR:", error);

    return NextResponse.json(
      { success: false, message: "Server error" },
      { status: 500 }
    );
  }
}