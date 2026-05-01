import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import fs from "fs";
import path from "path";

export async function generateCertificate({
  name,
  applicationNumber,
}: {
  name: string;
  applicationNumber: string;
}) {
  const pdfDoc = await PDFDocument.create();

  const imagePath = path.join(process.cwd(), "public/certificate-template.jpg");
  const imageBytes = fs.readFileSync(imagePath);

  const template = await pdfDoc.embedJpg(imageBytes);
  const page = pdfDoc.addPage([template.width, template.height]);

  page.drawImage(template, {
    x: 0,
    y: 0,
    width: template.width,
    height: template.height,
  });

  const bold = await pdfDoc.embedFont(StandardFonts.TimesRomanBold);
  const normal = await pdfDoc.embedFont(StandardFonts.TimesRoman);

  const width = template.width;

  // =========================
  // 📅 TENURE = 1 YEAR
  // =========================
  const start = new Date();
  const end = new Date();
  end.setFullYear(start.getFullYear() + 1);

  const formatDate = (d: Date) =>
    d.toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "long",
      year: "numeric",
    });

  const startText = formatDate(start);
  const endText = formatDate(end);
  const issueText = formatDate(start);

  // =========================
  // 🧾 NAME (AUTO-SCALE + CENTER)
  // =========================
  let nameSize = 60;
  const nameText = name.toUpperCase();
  let nameWidth = bold.widthOfTextAtSize(nameText, nameSize);

  while (nameWidth > width * 0.7) {
    nameSize -= 2;
    nameWidth = bold.widthOfTextAtSize(nameText, nameSize);
  }

  const padding = 20;

  page.drawRectangle({
    x: (width - nameWidth) / 2 - padding,
    y: 915,
    width: nameWidth + padding * 2,
    height: 70,
    color: rgb(0.98, 0.96, 0.91),
  });

  page.drawText(nameText, {
    x: (width - nameWidth) / 2,
    y: 925,
    size: nameSize,
    font: bold,
    color: rgb(0.45, 0.02, 0.03),
  });

  // =========================
  // 📅 TENURE (FIXED CLEAN)
  // =========================
  const tenureText = `${startText} to ${endText}`;
  const tenureSize = 20;
  const tenureWidth = bold.widthOfTextAtSize(tenureText, tenureSize);

  page.drawRectangle({
    x: (width - tenureWidth) / 2 - 60,
    y: 430,
    width: tenureWidth + 120,
    height: 90,
    color: rgb(0.98, 0.96, 0.91),
  });

  page.drawText(tenureText, {
    x: (width - tenureWidth) / 2,
    y: 470,
    size: tenureSize,
    font: bold,
    color: rgb(0.05, 0.05, 0.12),
  });

  // "(1 Year)"
  const yearText = "(1 Year)";
  const yearWidth = bold.widthOfTextAtSize(yearText, 18);

  page.drawText(yearText, {
    x: (width - yearWidth) / 2,
    y: 440,
    size: 18,
    font: bold,
    color: rgb(0.05, 0.05, 0.12),
  });

  // =========================
  // 📆 ISSUE DATE (FIXED)
  // =========================
  const issueLine = `Issued on this ${issueText}.`;
  const issueWidth = normal.widthOfTextAtSize(issueLine, 20);

  page.drawRectangle({
    x: (width - issueWidth) / 2 - 60,
    y: 330,
    width: issueWidth + 120,
    height: 60,
    color: rgb(0.98, 0.96, 0.91),
  });

  page.drawText(issueLine, {
    x: (width - issueWidth) / 2,
    y: 350,
    size: 20,
    font: normal,
    color: rgb(0.05, 0.05, 0.12),
  });

  // =========================
  // 🆔 APPLICATION NUMBER
  // =========================
  page.drawText(`Application No: ${applicationNumber}`, {
    x: 90,
    y: 45,
    size: 14,
    font: normal,
    color: rgb(0.1, 0.1, 0.1),
  });

  return await pdfDoc.save();
}