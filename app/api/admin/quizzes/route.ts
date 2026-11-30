import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/adminAuth";

export async function GET(req: NextRequest) {
  const { error } = await requireAdmin(req);
  if (error) return error;

  try {
    const quizzes = await prisma.quiz.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        teacher: {
          select: {
            id: true,
            fullName: true,
            subject: true,
          },
        },
        _count: {
          select: {
            questions: true,
            sessions: true,
          },
        },
      },
    });

    const items = quizzes.map((q) => ({
      id: q.id,
      title: q.title,
      subject: q.subject,
      isShared: q.isShared,
      teacherId: q.teacherId,
      teacherName: q.teacher?.fullName ?? null,
      teacherSubject: q.teacher?.subject ?? null,
      questionsCount: q._count.questions,
      sessionsCount: q._count.sessions,
      createdAt: q.createdAt.toISOString(),
    }));

    return NextResponse.json(items);
  } catch (error) {
    console.error("GET /api/admin/quizzes error:", error);
    return NextResponse.json({ error: "Ошибка загрузки списка тестов" }, { status: 500 });
  }
}
