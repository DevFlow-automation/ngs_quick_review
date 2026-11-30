import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedTeacher } from "@/lib/adminAuth";

export async function GET(req: NextRequest) {
  const teacher = await getAuthenticatedTeacher(req);
  try {
    if (!teacher || teacher.role !== "ADMIN") {
      return NextResponse.json({
        authenticated: false,
        teacher: teacher ?? null,
      });
    }
    return NextResponse.json({
      authenticated: true,
      teacher,
    });
  } catch (error) {
    console.error("GET /api/admin/me error:", error);
    return NextResponse.json({ error: "Ошибка проверки авторизации" }, { status: 500 });
  }
}
