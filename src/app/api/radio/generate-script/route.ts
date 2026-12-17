import { NextRequest, NextResponse } from "next/server";
import { writeRadioScript } from "@/lib/radio/write-script";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const result = await writeRadioScript(body);
  return NextResponse.json(result.data, { status: result.status });
}
