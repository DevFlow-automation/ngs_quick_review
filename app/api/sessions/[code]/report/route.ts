import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

type RouteContext = { params: Promise<{ code: string }> };
type OptionKey = "A" | "B" | "C" | "D";

const OPTION_KEYS: OptionKey[] = ["A", "B", "C", "D"];

function getOptionText(
  q: { optionA: string; optionB: string; optionC: string; optionD: string },
  key: OptionKey
): string {
  switch (key) {
    case "A":
      return q.optionA;
    case "B":
      return q.optionB;
    case "C":
      return q.optionC;
    case "D":
      return q.optionD;
  }
}

export async function GET(_req: NextRequest, { params }: RouteContext) {
  try {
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

    if (!session) {
      return NextResponse.json({ error: "Сессия не найдена" }, { status: 404 });
    }

    const totalQuestions = session.quiz.questions.length;
    const totalStudents = session.class.students.length;
    const responseMap = new Map(
      session.responses.map((r) => [`${r.studentId}_${r.questionId}`, r])
    );

    const studentMatrix = session.class.students.map((student) => {
      let correctCount = 0;
      let wrongCount = 0;
      let answeredCount = 0;

      const answers = session.quiz.questions.map((q) => {
        const resp = responseMap.get(`${student.id}_${q.id}`);
        const answerKey = (resp?.answer as OptionKey | undefined) ?? null;
        if (resp) {
          answeredCount++;
          if (resp.isCorrect) correctCount++;
          else wrongCount++;
        }
        return {
          questionId: q.id,
          questionOrder: q.order,
          questionText: q.text,
          answer: answerKey,
          answerText: answerKey ? getOptionText(q, answerKey) : null,
          correctOption: q.correctOption as OptionKey,
          correctText: getOptionText(q, q.correctOption as OptionKey),
          isCorrect: resp?.isCorrect ?? null,
          scannedAt: resp?.scannedAt ? resp.scannedAt.toISOString() : null,
        };
      });

      const unansweredCount = Math.max(0, totalQuestions - answeredCount);
      const scorePercent =
        totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;

      return {
        studentId: student.id,
        fullName: student.fullName,
        markerId: student.markerId,
        correctCount,
        wrongCount,
        unansweredCount,
        answeredCount,
        scorePercent,
        answers,
      };
    });

    const questionStats = session.quiz.questions.map((q) => {
      const options: Record<OptionKey, string> = {
        A: q.optionA,
        B: q.optionB,
        C: q.optionC,
        D: q.optionD,
      };

      const optionDistribution: Record<OptionKey, number> = { A: 0, B: 0, C: 0, D: 0 };
      const optionStudents: Record<
        OptionKey,
        Array<{ studentId: string; fullName: string; markerId: number }>
      > = { A: [], B: [], C: [], D: [] };

      const correctStudents: Array<{ studentId: string; fullName: string; markerId: number }> = [];
      const wrongStudents: Array<{
        studentId: string;
        fullName: string;
        markerId: number;
        answer: OptionKey;
        answerText: string;
      }> = [];
      const unansweredStudents: Array<{ studentId: string; fullName: string; markerId: number }> =
        [];

      for (const st of session.class.students) {
        const resp = responseMap.get(`${st.id}_${q.id}`);
        const brief = { studentId: st.id, fullName: st.fullName, markerId: st.markerId };
        if (!resp) {
          unansweredStudents.push(brief);
          continue;
        }
        const ans = resp.answer as OptionKey;
        if (OPTION_KEYS.includes(ans)) {
          optionDistribution[ans]++;
          optionStudents[ans].push(brief);
        }
        if (resp.isCorrect) {
          correctStudents.push(brief);
        } else {
          wrongStudents.push({
            ...brief,
            answer: ans,
            answerText: options[ans] ?? "",
          });
        }
      }

      const answeredCount = correctStudents.length + wrongStudents.length;
      const correctCount = correctStudents.length;
      const wrongCount = wrongStudents.length;
      const unansweredCount = unansweredStudents.length;
      const accuracyPercent =
        answeredCount > 0 ? Math.round((correctCount / answeredCount) * 100) : 0;

      // Самая частая неверная опция на этом вопросе
      let mostCommonMistake: { option: OptionKey; text: string; count: number } | null = null;
      for (const key of OPTION_KEYS) {
        if (key === q.correctOption) continue;
        const cnt = optionDistribution[key];
        if (cnt > 0 && (!mostCommonMistake || cnt > mostCommonMistake.count)) {
          mostCommonMistake = { option: key, text: options[key], count: cnt };
        }
      }

      return {
        questionId: q.id,
        order: q.order,
        text: q.text,
        options,
        correctOption: q.correctOption as OptionKey,
        correctText: options[q.correctOption as OptionKey],
        answeredCount,
        correctCount,
        wrongCount,
        unansweredCount,
        accuracyPercent,
        optionDistribution,
        optionStudents,
        correctStudents,
        wrongStudents,
        unansweredStudents,
        mostCommonMistake,
      };
    });

    const participatedStudents = studentMatrix.filter((s) => s.answeredCount > 0).length;
    const avgScorePercent =
      totalStudents > 0
        ? Math.round(
            studentMatrix.reduce((acc, s) => acc + s.scorePercent, 0) / totalStudents
          )
        : 0;
    const totalResponses = session.responses.length;
    const totalCorrect = session.responses.filter((r) => r.isCorrect).length;
    const totalWrong = totalResponses - totalCorrect;

    const distribution = {
      excellent: studentMatrix.filter((s) => s.scorePercent >= 85).length,
      good: studentMatrix.filter((s) => s.scorePercent >= 70 && s.scorePercent < 85).length,
      needsWork: studentMatrix.filter((s) => s.scorePercent >= 50 && s.scorePercent < 70).length,
      critical: studentMatrix.filter((s) => s.scorePercent < 50).length,
    };

    const answeredQuestions = questionStats.filter((q) => q.answeredCount > 0);
    const hardestQuestion =
      answeredQuestions.length > 0
        ? [...answeredQuestions].sort(
            (a, b) => a.accuracyPercent - b.accuracyPercent || b.wrongCount - a.wrongCount
          )[0]
        : null;
    const easiestQuestion =
      answeredQuestions.length > 0
        ? [...answeredQuestions].sort(
            (a, b) => b.accuracyPercent - a.accuracyPercent || a.wrongCount - b.wrongCount
          )[0]
        : null;

    return NextResponse.json({
      code: session.code,
      status: session.status,
      createdAt: session.createdAt.toISOString(),
      className: session.class.name,
      quizTitle: session.quiz.title,
      quizSubject: session.quiz.subject,
      teacherName: session.teacher?.fullName ?? null,
      totalQuestions,
      totalStudents,
      summary: {
        avgScorePercent,
        totalStudents,
        participatedStudents,
        totalResponses,
        totalCorrect,
        totalWrong,
        gapsCount: distribution.needsWork + distribution.critical,
        distribution,
        hardestQuestion: hardestQuestion
          ? {
              questionId: hardestQuestion.questionId,
              order: hardestQuestion.order,
              text: hardestQuestion.text,
              accuracyPercent: hardestQuestion.accuracyPercent,
              wrongCount: hardestQuestion.wrongCount,
            }
          : null,
        easiestQuestion: easiestQuestion
          ? {
              questionId: easiestQuestion.questionId,
              order: easiestQuestion.order,
              text: easiestQuestion.text,
              accuracyPercent: easiestQuestion.accuracyPercent,
            }
          : null,
      },
      studentMatrix,
      questionStats,
    });
  } catch (error) {
    console.error("GET /api/sessions/[code]/report error:", error);
    return NextResponse.json({ error: "Ошибка формирования отчёта" }, { status: 500 });
  }
}
