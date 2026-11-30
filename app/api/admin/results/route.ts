import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/adminAuth";
import {
  ensureArchiveTable,
  expireStaleSessions,
  syncFinishedSessionsToArchive,
} from "@/lib/sessionLifecycle";
import type { SessionReportPayload } from "@/lib/reportBuilder";

export async function GET(req: NextRequest) {
  const { error } = await requireAdmin(req);
  if (error) return error;

  try {
    await expireStaleSessions();
    await syncFinishedSessionsToArchive();
    await ensureArchiveTable();

    const search = (req.nextUrl.searchParams.get("search") ?? "").trim().toLowerCase();
    const teacherFilter = (req.nextUrl.searchParams.get("teacher") ?? "").trim();
    const classFilter = (req.nextUrl.searchParams.get("className") ?? "").trim();
    const subjectFilter = (req.nextUrl.searchParams.get("subject") ?? "").trim();
    const fromParam = req.nextUrl.searchParams.get("from");
    const toParam = req.nextUrl.searchParams.get("to");

    const [allArchives, activeSessionsCount, teachersCount] = await Promise.all([
      prisma.sessionArchive.findMany({
        orderBy: { startedAt: "desc" },
      }),
      prisma.session.count({ where: { status: "ACTIVE" } }),
      prisma.teacher.count(),
    ]);

    const teachersSet = new Set<string>();
    const classesSet = new Set<string>();
    const subjectsSet = new Set<string>();

    for (const a of allArchives) {
      if (a.teacherName) teachersSet.add(a.teacherName);
      if (a.className) classesSet.add(a.className);
      const subj = a.quizSubject || a.teacherSubject;
      if (subj) subjectsSet.add(subj);
    }

    const fromDate = fromParam ? new Date(fromParam) : null;
    const toDate = toParam ? new Date(`${toParam}T23:59:59.999Z`) : null;

    const filtered = allArchives.filter((a) => {
      if (teacherFilter) {
        if (teacherFilter === "__NONE__") {
          if (a.teacherName) return false;
        } else if (a.teacherName !== teacherFilter) {
          return false;
        }
      }
      if (classFilter && a.className !== classFilter) return false;
      if (subjectFilter) {
        const subj = a.quizSubject || a.teacherSubject || "";
        if (subj !== subjectFilter) return false;
      }
      if (fromDate && !Number.isNaN(fromDate.getTime()) && a.startedAt < fromDate) {
        return false;
      }
      if (toDate && !Number.isNaN(toDate.getTime()) && a.startedAt > toDate) {
        return false;
      }
      if (search) {
        const report = a.reportData as unknown as SessionReportPayload | null;
        const questionTexts = (report?.questionStats ?? [])
          .map((q) => q.text.toLowerCase())
          .join(" ");
        const hay = [
          a.sessionCode,
          a.quizTitle,
          a.quizSubject ?? "",
          a.className,
          a.teacherName ?? "",
          a.teacherSubject ?? "",
          questionTexts,
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

    // Сводная аналитика по всем архивным результатам (полная картина по школе)
    const byTeacherMap = new Map<
      string,
      {
        teacherName: string;
        teacherSubject: string | null;
        sessionsCount: number;
        totalResponses: number;
        totalCorrect: number;
        totalWrong: number;
        scoreSum: number;
        lastSessionAt: string;
      }
    >();

    const byClassMap = new Map<
      string,
      {
        className: string;
        sessionsCount: number;
        totalResponses: number;
        totalCorrect: number;
        totalWrong: number;
        scoreSum: number;
        gapsTotal: number;
        lastSessionAt: string;
      }
    >();

    let allScoreSum = 0;
    let allResponses = 0;
    let allCorrect = 0;
    let allWrong = 0;

    for (const a of allArchives) {
      const report = a.reportData as unknown as SessionReportPayload | null;
      const startedIso = a.startedAt.toISOString();

      allScoreSum += a.avgScorePercent;
      allResponses += a.totalResponses;
      allCorrect += a.totalCorrect;
      allWrong += a.totalWrong;

      const tKey = a.teacherName || "Без учителя";
      const tEntry = byTeacherMap.get(tKey) ?? {
        teacherName: tKey,
        teacherSubject: a.teacherSubject,
        sessionsCount: 0,
        totalResponses: 0,
        totalCorrect: 0,
        totalWrong: 0,
        scoreSum: 0,
        lastSessionAt: startedIso,
      };
      tEntry.sessionsCount += 1;
      tEntry.totalResponses += a.totalResponses;
      tEntry.totalCorrect += a.totalCorrect;
      tEntry.totalWrong += a.totalWrong;
      tEntry.scoreSum += a.avgScorePercent;
      if (!tEntry.teacherSubject && a.teacherSubject) {
        tEntry.teacherSubject = a.teacherSubject;
      }
      if (startedIso > tEntry.lastSessionAt) {
        tEntry.lastSessionAt = startedIso;
      }
      byTeacherMap.set(tKey, tEntry);

      const cEntry = byClassMap.get(a.className) ?? {
        className: a.className,
        sessionsCount: 0,
        totalResponses: 0,
        totalCorrect: 0,
        totalWrong: 0,
        scoreSum: 0,
        gapsTotal: 0,
        lastSessionAt: startedIso,
      };
      cEntry.sessionsCount += 1;
      cEntry.totalResponses += a.totalResponses;
      cEntry.totalCorrect += a.totalCorrect;
      cEntry.totalWrong += a.totalWrong;
      cEntry.scoreSum += a.avgScorePercent;
      cEntry.gapsTotal += report?.summary?.gapsCount ?? 0;
      if (startedIso > cEntry.lastSessionAt) {
        cEntry.lastSessionAt = startedIso;
      }
      byClassMap.set(a.className, cEntry);
    }

    const byTeacher = Array.from(byTeacherMap.values())
      .map((t) => ({
        teacherName: t.teacherName,
        teacherSubject: t.teacherSubject,
        sessionsCount: t.sessionsCount,
        totalResponses: t.totalResponses,
        totalCorrect: t.totalCorrect,
        totalWrong: t.totalWrong,
        avgScorePercent:
          t.sessionsCount > 0 ? Math.round(t.scoreSum / t.sessionsCount) : 0,
        lastSessionAt: t.lastSessionAt,
      }))
      .sort((a, b) => b.sessionsCount - a.sessionsCount);

    const byClass = Array.from(byClassMap.values())
      .map((c) => ({
        className: c.className,
        sessionsCount: c.sessionsCount,
        totalResponses: c.totalResponses,
        totalCorrect: c.totalCorrect,
        totalWrong: c.totalWrong,
        avgScorePercent:
          c.sessionsCount > 0 ? Math.round(c.scoreSum / c.sessionsCount) : 0,
        gapsTotal: c.gapsTotal,
        lastSessionAt: c.lastSessionAt,
      }))
      .sort((a, b) => a.className.localeCompare(b.className, "ru"));

    const results = filtered.map((a) => {
      const report = a.reportData as unknown as SessionReportPayload | null;
      return {
        id: a.id,
        sessionCode: a.sessionCode,
        className: a.className,
        quizTitle: a.quizTitle,
        quizSubject: a.quizSubject,
        teacherId: a.teacherId,
        teacherName: a.teacherName,
        teacherSubject: a.teacherSubject,
        status: a.status,
        closeReason: a.closeReason,
        startedAt: a.startedAt.toISOString(),
        closedAt: a.closedAt.toISOString(),
        totalStudents: a.totalStudents,
        participatedStudents: a.participatedStudents,
        totalQuestions: a.totalQuestions,
        totalResponses: a.totalResponses,
        totalCorrect: a.totalCorrect,
        totalWrong: a.totalWrong,
        avgScorePercent: a.avgScorePercent,
        gapsCount: report?.summary?.gapsCount ?? 0,
        hardestQuestion: report?.summary?.hardestQuestion ?? null,
        distribution: report?.summary?.distribution ?? {
          excellent: 0,
          good: 0,
          needsWork: 0,
          critical: 0,
        },
      };
    });

    return NextResponse.json({
      results,
      analytics: {
        totalArchived: allArchives.length,
        activeSessionsCount,
        teachersCount,
        avgScorePercent:
          allArchives.length > 0 ? Math.round(allScoreSum / allArchives.length) : 0,
        totalResponses: allResponses,
        totalCorrect: allCorrect,
        totalWrong: allWrong,
        byTeacher,
        byClass,
      },
      filterOptions: {
        teachers: Array.from(teachersSet).sort((a, b) => a.localeCompare(b, "ru")),
        classes: Array.from(classesSet).sort((a, b) => a.localeCompare(b, "ru")),
        subjects: Array.from(subjectsSet).sort((a, b) => a.localeCompare(b, "ru")),
      },
    });
  } catch (error) {
    console.error("GET /api/admin/results error:", error);
    return NextResponse.json({ error: "Ошибка загрузки архива результатов" }, { status: 500 });
  }
}
