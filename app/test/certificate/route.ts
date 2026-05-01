import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const applicationNumber = searchParams.get("applicationNumber");

    if (!applicationNumber) {
      return NextResponse.json({ success: false }, { status: 400 });
    }

    const basePath = path.join(process.cwd(), "storage");

    const folderName = fs.readdirSync(basePath).find((f) =>
      f.startsWith(applicationNumber)
    );

    if (!folderName) {
      return NextResponse.json({ success: false }, { status: 404 });
    }

    const certPath = path.join(basePath, folderName, "certificate.pdf");

    if (!fs.existsSync(certPath)) {
      return NextResponse.json(
        { success: false, message: "Certificate not found" },
        { status: 404 }
      );
    }

    const fileBuffer = fs.readFileSync(certPath);

    return new NextResponse(fileBuffer, {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename=certificate.pdf`,
      },
    });

  } catch (err) {
    console.error(err);
    return NextResponse.json({ success: false }, { status: 500 });
  }
}