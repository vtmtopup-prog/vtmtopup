import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";

export async function GET(request: NextRequest) {
  const { admin, error } = await requireAdmin(request);
  if (error || !admin) return error!;
  return NextResponse.json({ status: true, admin });
}
