import { NextRequest, NextResponse } from "next/server";
import { verifyFreeFireUid } from "@/lib/providers/ff-info";

async function handleCheck(uid: string) {
  const result = await verifyFreeFireUid(uid);
  if (result.status) {
    return NextResponse.json(
      {
        status: true,
        nickname: result.username,
        data: {
          status: true,
          username: result.username,
          developer: result.developer || "",
        },
      },
      { status: 200 }
    );
  }

  return NextResponse.json(
    { status: false, message: result.message || "Invalid UID or API Key Limit Reached" },
    { status: result.httpStatus }
  );
}

export async function GET(request: NextRequest) {
  const uid = new URL(request.url).searchParams.get("uid") || "";
  return handleCheck(uid);
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}));
  return handleCheck(String(body?.uid || ""));
}
