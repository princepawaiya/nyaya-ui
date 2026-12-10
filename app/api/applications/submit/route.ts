import { NextResponse } from "next/server";

export async function POST() {
  return NextResponse.json({ success: false, message: "Application submission is disabled in preview pending secure storage and approved privacy notice." }, { status: 503 });
}
