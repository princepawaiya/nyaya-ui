import { PDFDocument, StandardFonts } from "pdf-lib";

export async function generateApplicationPDF(data: any) {
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([600, 800]);

  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);

  let y = 760;

  const drawLine = (label: string, value: string) => {
    page.drawText(`${label}: ${value || "-"}`, {
      x: 50,
      y,
      size: 11,
      font,
    });
    y -= 18;
  };

  // 🔹 BASIC DETAILS
  drawLine("Application No", data.applicationNumber);
  drawLine("Name", `${data.firstName} ${data.lastName}`);
  drawLine("Email", data.email);
  drawLine("Phone", data.phone);
  drawLine("City", data.city);
  drawLine("State", data.state);

  y -= 10;

  // 🔹 PROFESSIONAL
  drawLine("Designation", data.designation);
  drawLine("Organisation", data.organisation);
  drawLine("Experience", data.experience);

  y -= 10;

  // 🔹 ARBITRATION
  drawLine("Total Arbitrations", data.totalArbitrations);
  drawLine("Sole Arbitrator", data.soleArbitrator);
  drawLine("Co-Arbitrator", data.coArbitrator);
  drawLine("Presiding Arbitrator", data.presidingArbitrator);
  drawLine("Awards Issued", data.awardsIssued);

  y -= 10;

  // 🔹 EXPERTISE
  drawLine("Primary Expertise", data.primaryExpertise);
  drawLine("Secondary Expertise", data.secondaryExpertise);
  drawLine("Industries", (data.industries || []).join(", "));

  return await pdfDoc.save();
}