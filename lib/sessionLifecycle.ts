import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  buildSessionReport,
  getSessionExpiresAt,
  isSessionExpired,
  SESSION_TTL_MS,
  type SessionCloseReason,
  type SessionWithReportRelations,
} from "@/lib/reportBuilder";

const globalForArchive = globalThis as unknown as {
  archiveTableReady?: Promise<void>;
  attendanceColumnReady?: Promise<void>;
};

const REPORT_INCLUDE = {
  class: { include: { students: { orderBy: { markerId: "asc" as const } } } },
  quiz: { include: { questions: { orderBy: { order: "asc" as const } } } },
  teacher: { select: { id: true, fullName: true, subject: true } },
  responses: true,
};

export async function ensureSessionAttendanceColumn(): Promise<void> {
  if (!globalForArchive.attendanceColumnReady) {
    globalForArchive.attendanceColumnReady = prisma
      .$executeRawUnsafe(
        `ALTER TABLE "Session" ADD COLUMN IF NOT EXISTS "absentStudentIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];`
      )
      .then(() => undefined)
      .catch((err) => {
        globalForArchive.attendanceColumnReady = undefined;
        throw err;
      });
  }

  return globalForArchive.attendanceColumnReady;
}

export async function ensureArchiveTable(): Promise<void> {
  await ensureSessionAttendanceColumn();
  if (!globalForArchive.archiveTableReady) {
    globalForArchive.archiveTableReady = (async () => {
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "SessionArchive" (
          "id" TEXT NOT NULL,
          "sessionId" TEXT,
          "sessionCode" TEXT NOT NULL,
          "className" TEXT NOT NULL,
          "quizTitle" TEXT NOT NULL,
          "quizSubject" TEXT,
          "teacherId" TEXT,
          "teacherName" TEXT,
          "teacherSubject" TEXT,
          "status" TEXT NOT NULL DEFAULT 'FINISHED',
          "closeReason" TEXT NOT NULL DEFAULT 'MANUAL',
          "startedAt" TIMESTAMP(3) NOT NULL,
          "closedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "totalStudents" INTEGER NOT NULL,
          "participatedStudents" INTEGER NOT NULL,
          "totalQuestions" INTEGER NOT NULL,
          "totalResponses" INTEGER NOT NULL,
          "totalCorrect" INTEGER NOT NULL,
          "totalWrong" INTEGER NOT NULL,
          "avgScorePercent" INTEGER NOT NULL,
          "reportData" JSONB NOT NULL,
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT "SessionArchive_pkey" PRIMARY KEY ("id")
        );
      `);
      await prisma.$executeRawUnsafe(
        `CREATE UNIQUE INDEX IF NOT EXISTS "SessionArchive_sessionId_key" ON "SessionArchive"("sessionId");`
      );
      await prisma.$executeRawUnsafe(
        `CREATE UNIQUE INDEX IF NOT EXISTS "SessionArchive_sessionCode_key" ON "SessionArchive"("sessionCode");`
      );
      await prisma.$executeRawUnsafe(
        `CREATE INDEX IF NOT EXISTS "SessionArchive_startedAt_idx" ON "SessionArchive"("startedAt");`
      );
      await prisma.$executeRawUnsafe(
        `CREATE INDEX IF NOT EXISTS "SessionArchive_closedAt_idx" ON "SessionArchive"("closedAt");`
      );
      await prisma.$executeRawUnsafe(
        `CREATE INDEX IF NOT EXISTS "SessionArchive_teacherName_idx" ON "SessionArchive"("teacherName");`
      );
      await prisma.$executeRawUnsafe(
        `CREATE INDEX IF NOT EXISTS "SessionArchive_className_idx" ON "SessionArchive"("className");`
      );
    })().catch((err) => {
      globalForArchive.archiveTableReady = undefined;
      throw err;
    });
  }

  return globalForArchive.archiveTableReady;
}

export async function saveSessionSnapshot(
  session: SessionWithReportRelations,
  options?: {
    closeReason?: SessionCloseReason;
    closedAt?: Date;
    statusOverride?: "ACTIVE" | "FINISHED";
  }
) {
  await ensureArchiveTable();

  const closeReason: SessionCloseReason = options?.closeReason ?? "MANUAL";
  const closedAt = options?.closedAt ?? new Date();
  const statusOverride = options?.statusOverride ?? "FINISHED";

  const report = buildSessionReport(session, {
    statusOverride,
    closedAt,
    closeReason,
    isArchived: true,
  });

  const payload = {
    sessionId: session.id,
    sessionCode: session.code,
    className: session.class.name,
    quizTitle: session.quiz.title,
    quizSubject: session.quiz.subject,
    teacherId: session.teacher?.id ?? null,
    teacherName: session.teacher?.fullName ?? null,
    teacherSubject: session.teacher?.subject ?? null,
    status: statusOverride,
    closeReason,
    startedAt: session.createdAt,
    closedAt,
    totalStudents: report.totalStudents,
    participatedStudents: report.summary.participatedStudents,
    totalQuestions: report.totalQuestions,
    totalResponses: report.summary.totalResponses,
    totalCorrect: report.summary.totalCorrect,
    totalWrong: report.summary.totalWrong,
    avgScorePercent: report.summary.avgScorePercent,
    reportData: report as unknown as Prisma.InputJsonValue,
  };

  return prisma.sessionArchive.upsert({
    where: { sessionCode: session.code },
    update: payload,
    create: payload,
  });
}

export async function closeSessionAndArchive(
  code: string,
  closeReason: SessionCloseReason = "MANUAL",
  closedAt: Date = new Date()
) {
  await ensureSessionAttendanceColumn();
  const session = await prisma.session.findUnique({
    where: { code },
    include: REPORT_INCLUDE,
  });

  if (!session) return null;

  const archive = await saveSessionSnapshot(session, {
    closeReason,
    closedAt,
    statusOverride: "FINISHED",
  });

  const updated =
    session.status !== "FINISHED"
      ? await prisma.session.update({
          where: { id: session.id },
          data: { status: "FINISHED" },
        })
      : session;

  return { session: updated, archive };
}

export async function closeAllActiveSessions(): Promise<number> {
  await ensureSessionAttendanceColumn();
  const activeSessions = await prisma.session.findMany({
    where: { status: "ACTIVE" },
    include: REPORT_INCLUDE,
  });

  if (activeSessions.length === 0) return 0;

  const now = new Date();
  for (const session of activeSessions) {
    const expired = isSessionExpired(session.createdAt, now);
    const reason: SessionCloseReason = expired ? "AUTO_24H" : "MANUAL";
    const closedAt = expired ? getSessionExpiresAt(session.createdAt) : now;
    await saveSessionSnapshot(session, {
      closeReason: reason,
      closedAt,
      statusOverride: "FINISHED",
    });
    await prisma.session.update({
      where: { id: session.id },
      data: { status: "FINISHED" },
    });
  }

  return activeSessions.length;
}

export async function expireStaleSessions(): Promise<number> {
  await ensureSessionAttendanceColumn();
  const cutoff = new Date(Date.now() - SESSION_TTL_MS);

  const stale = await prisma.session.findMany({
    where: {
      status: "ACTIVE",
      createdAt: { lte: cutoff },
    },
    include: REPORT_INCLUDE,
  });

  if (stale.length === 0) return 0;

  for (const session of stale) {
    const closedAt = getSessionExpiresAt(session.createdAt);
    await saveSessionSnapshot(session, {
      closeReason: "AUTO_24H",
      closedAt,
      statusOverride: "FINISHED",
    });
    await prisma.session.update({
      where: { id: session.id },
      data: { status: "FINISHED" },
    });
  }

  return stale.length;
}

export async function syncFinishedSessionsToArchive(): Promise<number> {
  await ensureArchiveTable();

  const existingArchives = await prisma.sessionArchive.findMany({
    select: { sessionCode: true },
  });
  const archivedCodes = new Set(existingArchives.map((a) => a.sessionCode));

  const finishedSessions = await prisma.session.findMany({
    where: { status: "FINISHED" },
    include: REPORT_INCLUDE,
  });

  let synced = 0;
  for (const session of finishedSessions) {
    if (archivedCodes.has(session.code)) continue;
    await saveSessionSnapshot(session, {
      closeReason: "LEGACY",
      closedAt: getSessionExpiresAt(session.createdAt),
      statusOverride: "FINISHED",
    });
    synced++;
  }

  return synced;
}

export async function archiveSessionsBeforeDelete(
  where: Prisma.SessionWhereInput,
  options?: { onlyWithResponses?: boolean; closeReason?: SessionCloseReason }
): Promise<number> {
  await ensureSessionAttendanceColumn();
  const sessions = await prisma.session.findMany({
    where,
    include: REPORT_INCLUDE,
  });

  let count = 0;
  for (const session of sessions) {
    if (options?.onlyWithResponses && session.responses.length === 0) {
      continue;
    }
    const existing = await ensureArchiveTable().then(() =>
      prisma.sessionArchive.findUnique({
        where: { sessionCode: session.code },
        select: { id: true, teacherName: true },
      })
    );
    // Preserve already-captured snapshot if teacherName was already saved and session is finished
    if (existing && session.status === "FINISHED" && existing.teacherName) {
      continue;
    }
    await saveSessionSnapshot(session, {
      closeReason: options?.closeReason ?? "ARCHIVED_ON_DELETE",
      closedAt: new Date(),
      statusOverride: "FINISHED",
    });
    count++;
  }

  return count;
}
