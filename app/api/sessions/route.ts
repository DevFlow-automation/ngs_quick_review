import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedTeacher } from "@/lib/adminAuth";
import { getSessionExpiresAt } from "@/lib/reportBuilder";
import {
  ensureSessionAttendanceColumn,
  expireStaleSessions,
} from "@/lib/sessionLifecycle";

function generateShortCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let res = "";
  for (let i = 0; i < 5; i++) {
    res += chars[Math.floor(Math.random() * chars.length)];
  }
  return res;
}

export async function GET(req: NextRequest) {
  const authTeacher = await getAuthenticatedTeacher(req);
  const teacherIdParam = req.nextUrl.searchParams.get("teacherId")?.trim() || null;
  const effectiveTeacherId = authTeacher?.id ?? teacherIdParam;

  if (!effectiveTeacherId) {
    return NextResponse.json([]);
  }

  try {
    await expireStaleSessions();

    const sessions = await prisma.session.findMany({
      where: { teacherId: effectiveTeacherId },
      take: 30,
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
      include: {
        class: { select: { name: true } },
        quiz: {
          select: {
            title: true,
            subject: true,
            _count: { select: { questions: true } },
          },
        },
        teacher: { select: { fullName: true, subject: true } },
        _count: { select: { responses: true } },
      },
    });

    const nowMs = Date.now();
    const enriched = sessions.map((s) => {
      const expiresAt = getSessionExpiresAt(s.createdAt);
      return {
        ...s,
        expiresAt: expiresAt.toISOString(),
        remainingMs: s.status === "ACTIVE" ? Math.max(0, expiresAt.getTime() - nowMs) : 0,
      };
    });

    return NextResponse.json(enriched);
  } catch (error) {
    console.error("GET /api/sessions error:", error);
    return NextResponse.json({ error: "Ошибка загрузки сессий" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const authTeacher = await getAuthenticatedTeacher(req);
  try {
    await ensureSessionAttendanceColumn();
    const body = await req.json();
    const { classId, quizId, teacherId } = body as {
      classId?: string;
      quizId?: string;
      teacherId?: string;
    };

    if (!classId || !quizId) {
      return NextResponse.json({ error: "Выберите класс и тест" }, { status: 400 });
    }

    let code = generateShortCode();
    for (let attempt = 0; attempt < 5; attempt++) {
      const exists = await prisma.session.findUnique({ where: { code } });
      if (!exists) break;
      code = generateShortCode();
    }

    const session = await prisma.session.create({
      data: {
        code,
        classId,
        quizId,
        teacherId: authTeacher?.id ?? (teacherId || null),
        status: "ACTIVE",
      },
    });

    return NextResponse.json(
      {
        ...session,
        expiresAt: getSessionExpiresAt(session.createdAt).toISOString(),
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/sessions error:", error);
    return NextResponse.json({ error: "Ошибка запуска сессии" }, { status: 500 });
  }
}
