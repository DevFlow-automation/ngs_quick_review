import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedTeacher } from "@/lib/adminAuth";
import { getSessionExpiresAt, isSessionExpired } from "@/lib/reportBuilder";
import {
  archiveSessionsBeforeDelete,
  closeSessionAndArchive,
  ensureSessionAttendanceColumn,
  saveSessionSnapshot,
} from "@/lib/sessionLifecycle";
import type { SessionCloseReason } from "@/lib/reportBuilder";

type RouteContext = { params: Promise<{ code: string }> };

export async function GET(req: NextRequest, { params }: RouteContext) {
  try {
    await ensureSessionAttendanceColumn();
    const { code } = await params;
    const isTeacher = req.nextUrl.searchParams.get("role") === "teacher";

    const session = await prisma.session.findUnique({
      where: { code },
      include: {
        class: {
          include: {
            students: { orderBy: { markerId: "asc" } },
          },
        },
        quiz: {
          include: {
            questions: { orderBy: { order: "asc" } },
          },
        },
      },
    });

    if (!session) {
      return NextResponse.json({ error: "Сессия не найдена" }, { status: 404 });
    }

    let currentStatus = session.status;
    if (currentStatus === "ACTIVE" && isSessionExpired(session.createdAt)) {
      await closeSessionAndArchive(
        session.code,
        "AUTO_24H",
        getSessionExpiresAt(session.createdAt)
      );
      currentStatus = "FINISHED";
    }

    const currentQuestion = session.quiz.questions[session.currentQuestionIdx] ?? null;

    const responses = currentQuestion
      ? await prisma.response.findMany({
          where: {
            sessionId: session.id,
            questionId: currentQuestion.id,
          },
          select: {
            studentId: true,
            answer: true,
            isCorrect: true,
            scannedAt: true,
          },
        })
      : [];

    const safeQuestions = session.quiz.questions.map((q, idx) => ({
      id: q.id,
      order: q.order,
      text: q.text,
      optionA: q.optionA,
      optionB: q.optionB,
      optionC: q.optionC,
      optionD: q.optionD,
      correctOption:
        isTeacher || (session.revealAnswer && idx === session.currentQuestionIdx)
          ? q.correctOption
          : null,
    }));

    return NextResponse.json({
      id: session.id,
      code: session.code,
      status: currentStatus,
      createdAt: session.createdAt.toISOString(),
      expiresAt: getSessionExpiresAt(session.createdAt).toISOString(),
      currentQuestionIdx: session.currentQuestionIdx,
      revealAnswer: session.revealAnswer,
      absentStudentIds: session.absentStudentIds ?? [],
      className: session.class.name,
      quizTitle: session.quiz.title,
      students: session.class.students,
      questions: safeQuestions,
      responses: responses.map((r) => ({
        studentId: r.studentId,
        answer: isTeacher || session.revealAnswer ? r.answer : "SCANNED",
        isCorrect: isTeacher || session.revealAnswer ? r.isCorrect : null,
      })),
    });
  } catch (error) {
    console.error("GET /api/sessions/[code] error:", error);
    return NextResponse.json({ error: "Ошибка сервера" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest, { params }: RouteContext) {
  try {
    await ensureSessionAttendanceColumn();
    const { code } = await params;
    const body = await req.json();

    const session = await prisma.session.findUnique({
      where: { code },
      include: {
        class: { include: { students: { orderBy: { markerId: "asc" } } } },
        quiz: { include: { questions: { orderBy: { order: "asc" } } } },
        teacher: { select: { id: true, fullName: true, subject: true } },
        responses: true,
      },
    });

    if (!session) {
      return NextResponse.json({ error: "Сессия не найдена" }, { status: 404 });
    }

    const hasAttendanceUpdate =
      typeof body.toggleAbsentStudentId === "string" ||
      Array.isArray(body.setAbsentStudentIds) ||
      Array.isArray(body.markAbsentStudentIds) ||
      Array.isArray(body.unmarkAbsentStudentIds);

    const hasSessionControlUpdate =
      typeof body.currentQuestionIdx === "number" ||
      typeof body.revealAnswer === "boolean" ||
      typeof body.resetQuestionId === "string" ||
      body.reset === true ||
      body.status === "ACTIVE" ||
      body.status === "FINISHED";

    // Вычисляем новый список отсутствующих (разрешаем менять даже для завершённых сессий, чтобы поправить отчёт)
    let nextAbsentStudentIds: string[] | undefined;
    if (hasAttendanceUpdate) {
      const validIds = new Set(session.class.students.map((s) => s.id));
      const nextSet = new Set(
        (session.absentStudentIds ?? []).filter((id) => validIds.has(id))
      );

      if (Array.isArray(body.setAbsentStudentIds)) {
        nextSet.clear();
        for (const id of body.setAbsentStudentIds) {
          if (typeof id === "string" && validIds.has(id)) nextSet.add(id);
        }
      }
      if (Array.isArray(body.markAbsentStudentIds)) {
        for (const id of body.markAbsentStudentIds) {
          if (typeof id === "string" && validIds.has(id)) nextSet.add(id);
        }
      }
      if (Array.isArray(body.unmarkAbsentStudentIds)) {
        for (const id of body.unmarkAbsentStudentIds) {
          if (typeof id === "string") nextSet.delete(id);
        }
      }
      if (typeof body.toggleAbsentStudentId === "string" && validIds.has(body.toggleAbsentStudentId)) {
        if (nextSet.has(body.toggleAbsentStudentId)) {
          nextSet.delete(body.toggleAbsentStudentId);
        } else {
          nextSet.add(body.toggleAbsentStudentId);
        }
      }

      nextAbsentStudentIds = Array.from(nextSet);
    }

    // Если обновляем ТОЛЬКО посещаемость (в том числе у завершённой сессии из /report)
    if (hasAttendanceUpdate && !hasSessionControlUpdate && nextAbsentStudentIds !== undefined) {
      const updated = await prisma.session.update({
        where: { code },
        data: { absentStudentIds: nextAbsentStudentIds },
      });

      if (session.status === "FINISHED") {
        const existingArchive = await prisma.sessionArchive.findUnique({
          where: { sessionCode: session.code },
          select: { closedAt: true, closeReason: true },
        });
        await saveSessionSnapshot(
          { ...session, absentStudentIds: nextAbsentStudentIds },
          {
            closedAt: existingArchive?.closedAt ?? new Date(),
            closeReason: (existingArchive?.closeReason as SessionCloseReason) ?? "MANUAL",
            statusOverride: "FINISHED",
          }
        );
      }

      return NextResponse.json(updated);
    }

    // Если сессия просрочена (>24ч), автоматически закрываем и архивируем
    if (session.status === "ACTIVE" && isSessionExpired(session.createdAt)) {
      const archived = await closeSessionAndArchive(
        code,
        "AUTO_24H",
        getSessionExpiresAt(session.createdAt)
      );
      if (body.status === "FINISHED") {
        return NextResponse.json(archived?.session ?? { ...session, status: "FINISHED" });
      }
      return NextResponse.json(
        { error: "Сессия автоматически завершена (истекли 24 часа)" },
        { status: 409 }
      );
    }

    // Явное закрытие сессии — сохраняем полный снапшот в архив
    if (body.status === "FINISHED") {
      if (nextAbsentStudentIds !== undefined) {
        await prisma.session.update({
          where: { code },
          data: { absentStudentIds: nextAbsentStudentIds },
        });
      }
      const archived = await closeSessionAndArchive(code, "MANUAL");
      return NextResponse.json(archived?.session ?? { ...session, status: "FINISHED" });
    }

    if (session.status === "FINISHED" && body.status !== "ACTIVE" && body.reset !== true) {
      return NextResponse.json({ error: "Сессия уже завершена" }, { status: 409 });
    }

    const maxIdx = Math.max(0, session.quiz.questions.length - 1);
    const dataToUpdate: {
      currentQuestionIdx?: number;
      revealAnswer?: boolean;
      status?: "ACTIVE" | "FINISHED";
      absentStudentIds?: string[];
    } = {};

    if (nextAbsentStudentIds !== undefined) {
      dataToUpdate.absentStudentIds = nextAbsentStudentIds;
    }

    if (typeof body.currentQuestionIdx === "number") {
      dataToUpdate.currentQuestionIdx = Math.max(0, Math.min(maxIdx, body.currentQuestionIdx));
      dataToUpdate.revealAnswer = false;
    }
    if (typeof body.revealAnswer === "boolean") {
      dataToUpdate.revealAnswer = body.revealAnswer;
    }
    if (body.status === "ACTIVE") {
      dataToUpdate.status = "ACTIVE";
    }

    if (typeof body.resetQuestionId === "string") {
      await prisma.response.deleteMany({
        where: {
          sessionId: session.id,
          questionId: body.resetQuestionId,
        },
      });
      dataToUpdate.revealAnswer = false;
    }

    if (body.reset === true) {
      await prisma.response.deleteMany({
        where: { sessionId: session.id },
      });
      dataToUpdate.currentQuestionIdx = 0;
      dataToUpdate.revealAnswer = false;
      dataToUpdate.status = "ACTIVE";
    }

    const updated = await prisma.session.update({
      where: { code },
      data: dataToUpdate,
    });

    return NextResponse.json(updated);
  } catch (error) {
    console.error("PATCH /api/sessions/[code] error:", error);
    return NextResponse.json({ error: "Ошибка обновления сессии" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: RouteContext) {
  try {
    await ensureSessionAttendanceColumn();
    const { code } = await params;
    const cookieActor = await getAuthenticatedTeacher(req);
    const teacherId = cookieActor?.id ?? req.nextUrl.searchParams.get("teacherId");

    if (!teacherId) {
      return NextResponse.json({ error: "Требуется авторизация" }, { status: 401 });
    }

    const [actor, session] = await Promise.all([
      prisma.teacher.findUnique({ where: { id: teacherId } }),
      prisma.session.findUnique({ where: { code } }),
    ]);

    if (!session) {
      return NextResponse.json({ error: "Сессия не найдена" }, { status: 404 });
    }
    if (!actor || (actor.role !== "ADMIN" && session.teacherId !== actor.id)) {
      return NextResponse.json(
        { error: "Нет прав на удаление этого опроса" },
        { status: 403 }
      );
    }

    // Перед удалением живой сессии сохраняем результаты в архив (если были ответы)
    await archiveSessionsBeforeDelete(
      { code },
      { onlyWithResponses: true, closeReason: "ARCHIVED_ON_DELETE" }
    );

    await prisma.session.delete({ where: { code } });
    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error("DELETE /api/sessions/[code] error:", error);
    return NextResponse.json({ error: "Ошибка удаления опроса" }, { status: 500 });
  }
}
