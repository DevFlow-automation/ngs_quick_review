import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/adminAuth";
import { archiveSessionsBeforeDelete } from "@/lib/sessionLifecycle";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: RouteContext) {
  const { error } = await requireAdmin(req);
  if (error) return error;

  try {
    const { id } = await params;

    const quiz = await prisma.quiz.findUnique({
      where: { id },
      include: {
        teacher: {
          select: {
            id: true,
            fullName: true,
            subject: true,
          },
        },
        questions: {
          orderBy: { order: "asc" },
        },
        _count: {
          select: {
            sessions: true,
          },
        },
      },
    });

    if (!quiz) {
      return NextResponse.json({ error: "Тест не найден" }, { status: 404 });
    }

    return NextResponse.json({
      id: quiz.id,
      title: quiz.title,
      subject: quiz.subject,
      isShared: quiz.isShared,
      createdAt: quiz.createdAt.toISOString(),
      teacherName: quiz.teacher?.fullName ?? null,
      teacherSubject: quiz.teacher?.subject ?? null,
      sessionsCount: quiz._count.sessions,
      questions: quiz.questions,
    });
  } catch (error) {
    console.error("GET /api/admin/quizzes/[id] error:", error);
    return NextResponse.json({ error: "Ошибка загрузки теста" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest, { params }: RouteContext) {
  const { error } = await requireAdmin(req);
  if (error) return error;

  try {
    const { id } = await params;
    const body = await req.json();
    const { title, subject, isShared } = body as {
      title?: string;
      subject?: string | null;
      isShared?: boolean;
    };

    const existing = await prisma.quiz.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Тест не найден" }, { status: 404 });
    }

    const data: {
      title?: string;
      subject?: string | null;
      isShared?: boolean;
    } = {};

    if (typeof title === "string") {
      const clean = title.trim();
      if (!clean) {
        return NextResponse.json(
          { error: "Название теста не может быть пустым" },
          { status: 400 }
        );
      }
      data.title = clean;
    }
    if (subject !== undefined) {
      data.subject = typeof subject === "string" ? subject.trim() || null : null;
    }
    if (typeof isShared === "boolean") {
      data.isShared = isShared;
    }

    const updated = await prisma.quiz.update({
      where: { id },
      data,
    });

    return NextResponse.json({
      ...updated,
      createdAt: updated.createdAt.toISOString(),
    });
  } catch (error) {
    console.error("PATCH /api/admin/quizzes/[id] error:", error);
    return NextResponse.json({ error: "Ошибка обновления теста" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: RouteContext) {
  const { error } = await requireAdmin(req);
  if (error) return error;

  try {
    const { id } = await params;

    const existing = await prisma.quiz.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Тест не найден" }, { status: 404 });
    }

    // Сохраняем результаты опросов по этому тесту в архив до удаления
    await archiveSessionsBeforeDelete(
      { quizId: id },
      { onlyWithResponses: true, closeReason: "ARCHIVED_ON_DELETE" }
    );

    await prisma.quiz.delete({ where: { id } });
    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error("DELETE /api/admin/quizzes/[id] error:", error);
    return NextResponse.json({ error: "Ошибка удаления теста" }, { status: 500 });
  }
}
