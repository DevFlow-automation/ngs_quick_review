import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/adminAuth";
import { getSessionExpiresAt } from "@/lib/reportBuilder";
import {
  closeAllActiveSessions,
  closeSessionAndArchive,
  ensureArchiveTable,
  expireStaleSessions,
} from "@/lib/sessionLifecycle";

export async function GET(req: NextRequest) {
  const { error } = await requireAdmin(req);
  if (error) return error;

  try {
    const expiredCount = await expireStaleSessions();
    await ensureArchiveTable();

    const statusParam = req.nextUrl.searchParams.get("status");
    const where =
      statusParam === "ACTIVE" || statusParam === "FINISHED"
        ? { status: statusParam as "ACTIVE" | "FINISHED" }
        : undefined;

    const [sessions, archives] = await Promise.all([
      prisma.session.findMany({
        where,
        take: 100,
        orderBy: [{ status: "asc" }, { createdAt: "desc" }],
        include: {
          class: { select: { name: true, _count: { select: { students: true } } } },
          quiz: {
            select: {
              title: true,
              subject: true,
              _count: { select: { questions: true } },
            },
          },
          teacher: { select: { id: true, fullName: true, subject: true } },
          _count: { select: { responses: true } },
        },
      }),
      prisma.sessionArchive.findMany({
        select: { sessionCode: true, closedAt: true, closeReason: true },
      }),
    ]);

    const archiveMap = new Map(archives.map((a) => [a.sessionCode, a]));
    const nowMs = Date.now();

    const items = sessions.map((s) => {
      const expiresAt = getSessionExpiresAt(s.createdAt);
      const remainingMs = Math.max(0, expiresAt.getTime() - nowMs);
      const archived = archiveMap.get(s.code);
      return {
        id: s.id,
        code: s.code,
        status: s.status,
        createdAt: s.createdAt.toISOString(),
        expiresAt: expiresAt.toISOString(),
        remainingMs: s.status === "ACTIVE" ? remainingMs : 0,
        className: s.class.name,
        totalStudents: s.class._count.students,
        quizTitle: s.quiz.title,
        quizSubject: s.quiz.subject,
        totalQuestions: s.quiz._count.questions,
        teacherId: s.teacher?.id ?? null,
        teacherName: s.teacher?.fullName ?? null,
        teacherSubject: s.teacher?.subject ?? null,
        responsesCount: s._count.responses,
        isArchived: Boolean(archived),
        closedAt: archived?.closedAt ? archived.closedAt.toISOString() : null,
        closeReason: archived?.closeReason ?? null,
      };
    });

    return NextResponse.json({
      expiredCount,
      sessions: items,
    });
  } catch (error) {
    console.error("GET /api/admin/sessions error:", error);
    return NextResponse.json({ error: "Ошибка загрузки сессий" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const { error } = await requireAdmin(req);
    if (error) return error;

    const body = await req.json();
    const { action, code } = body as {
      action?: "close_one" | "close_all_active" | "expire_stale";
      code?: string;
    };

    if (action === "close_one") {
      if (!code) {
        return NextResponse.json({ error: "Укажите код сессии" }, { status: 400 });
      }
      const res = await closeSessionAndArchive(code, "MANUAL");
      if (!res) {
        return NextResponse.json({ error: "Сессия не найдена" }, { status: 404 });
      }
      return NextResponse.json({
        closed: 1,
        code,
        archiveId: res.archive.id,
      });
    }

    if (action === "close_all_active") {
      const closed = await closeAllActiveSessions();
      return NextResponse.json({ closed });
    }

    if (action === "expire_stale") {
      const closed = await expireStaleSessions();
      return NextResponse.json({ closed });
    }

    return NextResponse.json({ error: "Неизвестное действие" }, { status: 400 });
  } catch (error) {
    console.error("POST /api/admin/sessions error:", error);
    return NextResponse.json({ error: "Ошибка управления сессиями" }, { status: 500 });
  }
}
