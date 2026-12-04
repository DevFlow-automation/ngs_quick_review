import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  buildSessionReport,
  getSessionExpiresAt,
  isSessionExpired,
  type SessionCloseReason,
  type SessionReportPayload,
} from "@/lib/reportBuilder";
import {
  closeSessionAndArchive,
  ensureArchiveTable,
  ensureSessionAttendanceColumn,
} from "@/lib/sessionLifecycle";

type RouteContext = { params: Promise<{ code: string }> };

export async function GET(_req: NextRequest, { params }: RouteContext) {
  try {
    await ensureSessionAttendanceColumn();
    const { code } = await params;

    const session = await prisma.session.findUnique({
      where: { code },
      include: {
        class: { include: { students: { orderBy: { markerId: "asc" } } } },
        quiz: { include: { questions: { orderBy: { order: "asc" } } } },
        teacher: { select: { id: true, fullName: true, subject: true } },
        responses: true,
      },
    });

    await ensureArchiveTable();

    if (!session) {
      const archive = await prisma.sessionArchive.findUnique({
        where: { sessionCode: code },
      });

      if (!archive) {
        return NextResponse.json({ error: "Сессия не найдена" }, { status: 404 });
      }

      const archivedReport = archive.reportData as unknown as SessionReportPayload;
      return NextResponse.json({
        ...archivedReport,
        status: "FINISHED",
        closedAt: archive.closedAt.toISOString(),
        closeReason: archive.closeReason as SessionCloseReason,
        isArchived: true,
        canEditAttendance: false,
        teacherName: archivedReport.teacherName ?? archive.teacherName,
        teacherSubject: archivedReport.teacherSubject ?? archive.teacherSubject,
      });
    }

    let statusOverride: "ACTIVE" | "FINISHED" = session.status;
    let closedAt: Date | null = null;
    let closeReason: SessionCloseReason | null = null;

    if (session.status === "ACTIVE" && isSessionExpired(session.createdAt)) {
      const expiresAt = getSessionExpiresAt(session.createdAt);
      await closeSessionAndArchive(session.code, "AUTO_24H", expiresAt);
      statusOverride = "FINISHED";
      closedAt = expiresAt;
      closeReason = "AUTO_24H";
    } else if (session.status === "FINISHED") {
      const existingArchive = await prisma.sessionArchive.findUnique({
        where: { sessionCode: session.code },
        select: { closedAt: true, closeReason: true, teacherName: true, teacherSubject: true },
      });
      if (existingArchive) {
        closedAt = existingArchive.closedAt;
        closeReason = existingArchive.closeReason as SessionCloseReason;
      }
    }

    const report = buildSessionReport(session, {
      statusOverride,
      closedAt,
      closeReason,
      isArchived: false,
      canEditAttendance: true,
    });

    // Если учитель был удалён позже, подтягиваем его сохранённое ФИО из архива
    if (!report.teacherName) {
      const existingArchive = await prisma.sessionArchive.findUnique({
        where: { sessionCode: session.code },
        select: { teacherName: true, teacherSubject: true },
      });
      if (existingArchive?.teacherName) {
        report.teacherName = existingArchive.teacherName;
        report.teacherSubject = existingArchive.teacherSubject;
      }
    }

    return NextResponse.json(report);
  } catch (error) {
    console.error("GET /api/sessions/[code]/report error:", error);
    return NextResponse.json({ error: "Ошибка формирования отчёта" }, { status: 500 });
  }
}
