export type OptionKey = "A" | "B" | "C" | "D";
export const OPTION_KEYS: OptionKey[] = ["A", "B", "C", "D"];

export type SessionCloseReason = "MANUAL" | "AUTO_24H" | "ARCHIVED_ON_DELETE" | "LEGACY";

export interface StudentBrief {
  studentId: string;
  fullName: string;
  markerId: number;
}

export interface WrongStudentItem extends StudentBrief {
  answer: OptionKey;
  answerText: string;
}

export interface QuestionStat {
  questionId: string;
  order: number;
  text: string;
  options: Record<OptionKey, string>;
  correctOption: OptionKey;
  correctText: string;
  answeredCount: number;
  correctCount: number;
  wrongCount: number;
  unansweredCount: number;
  accuracyPercent: number;
  optionDistribution: Record<OptionKey, number>;
  optionStudents: Record<OptionKey, StudentBrief[]>;
  correctStudents: StudentBrief[];
  wrongStudents: WrongStudentItem[];
  unansweredStudents: StudentBrief[];
  mostCommonMistake: { option: OptionKey; text: string; count: number } | null;
}

export interface StudentAnswerDetail {
  questionId: string;
  questionOrder: number;
  questionText: string;
  answer: OptionKey | null;
  answerText: string | null;
  correctOption: OptionKey;
  correctText: string;
  isCorrect: boolean | null;
  scannedAt: string | null;
}

export interface StudentRow {
  studentId: string;
  fullName: string;
  markerId: number;
  isAbsent?: boolean;
  correctCount: number;
  wrongCount: number;
  unansweredCount: number;
  answeredCount: number;
  scorePercent: number;
  answers: StudentAnswerDetail[];
}

export interface ReportSummary {
  avgScorePercent: number;
  totalStudents: number;
  classTotalStudents?: number;
  absentCount?: number;
  absentStudents?: StudentBrief[];
  participatedStudents: number;
  totalResponses: number;
  totalCorrect: number;
  totalWrong: number;
  gapsCount: number;
  distribution: {
    excellent: number;
    good: number;
    needsWork: number;
    critical: number;
  };
  hardestQuestion: {
    questionId: string;
    order: number;
    text: string;
    accuracyPercent: number;
    wrongCount: number;
  } | null;
  easiestQuestion: {
    questionId: string;
    order: number;
    text: string;
    accuracyPercent: number;
  } | null;
}

export interface SessionReportPayload {
  code: string;
  status: "ACTIVE" | "FINISHED";
  createdAt: string;
  expiresAt: string;
  closedAt?: string | null;
  closeReason?: SessionCloseReason | null;
  isArchived?: boolean;
  className: string;
  quizTitle: string;
  quizSubject: string | null;
  teacherId?: string | null;
  teacherName: string | null;
  teacherSubject?: string | null;
  totalQuestions: number;
  totalStudents: number;
  classTotalStudents?: number;
  absentStudentIds?: string[];
  canEditAttendance?: boolean;
  summary: ReportSummary;
  studentMatrix: StudentRow[];
  questionStats: QuestionStat[];
}

export interface SessionWithReportRelations {
  id: string;
  code: string;
  status: "ACTIVE" | "FINISHED";
  absentStudentIds?: string[];
  createdAt: Date;
  class: {
    name: string;
    students: Array<{
      id: string;
      fullName: string;
      markerId: number;
    }>;
  };
  quiz: {
    title: string;
    subject: string | null;
    questions: Array<{
      id: string;
      order: number;
      text: string;
      optionA: string;
      optionB: string;
      optionC: string;
      optionD: string;
      correctOption: string;
    }>;
  };
  teacher: {
    id: string;
    fullName: string;
    subject: string;
  } | null;
  responses: Array<{
    studentId: string;
    questionId: string;
    answer: string;
    isCorrect: boolean;
    scannedAt: Date;
  }>;
}

export const SESSION_TTL_HOURS = 24;
export const SESSION_TTL_MS = SESSION_TTL_HOURS * 60 * 60 * 1000;

export function getSessionExpiresAt(createdAt: Date): Date {
  return new Date(createdAt.getTime() + SESSION_TTL_MS);
}

export function isSessionExpired(createdAt: Date, now: Date = new Date()): boolean {
  return now.getTime() - createdAt.getTime() >= SESSION_TTL_MS;
}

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

export function buildSessionReport(
  session: SessionWithReportRelations,
  options?: {
    statusOverride?: "ACTIVE" | "FINISHED";
    closedAt?: Date | null;
    closeReason?: SessionCloseReason | null;
    isArchived?: boolean;
    canEditAttendance?: boolean;
  }
): SessionReportPayload {
  const totalQuestions = session.quiz.questions.length;
  const classTotalStudents = session.class.students.length;
  const validStudentIds = new Set(session.class.students.map((s) => s.id));
  const absentSet = new Set(
    (session.absentStudentIds ?? []).filter((id) => validStudentIds.has(id))
  );
  const presentStudents = session.class.students.filter((s) => !absentSet.has(s.id));
  const absentStudentsBrief: StudentBrief[] = session.class.students
    .filter((s) => absentSet.has(s.id))
    .map((s) => ({
      studentId: s.id,
      fullName: s.fullName,
      markerId: s.markerId,
    }));
  const totalStudents = presentStudents.length;

  const responseMap = new Map(
    session.responses.map((r) => [`${r.studentId}_${r.questionId}`, r])
  );

  const studentMatrix: StudentRow[] = session.class.students.map((student) => {
    const isAbsent = absentSet.has(student.id);
    let correctCount = 0;
    let wrongCount = 0;
    let answeredCount = 0;

    const answers: StudentAnswerDetail[] = session.quiz.questions.map((q) => {
      const resp = isAbsent ? undefined : responseMap.get(`${student.id}_${q.id}`);
      const answerKey = (resp?.answer as OptionKey | undefined) ?? null;
      if (resp) {
        answeredCount++;
        if (resp.isCorrect) correctCount++;
        else wrongCount++;
      }
      const correctOpt = q.correctOption as OptionKey;
      return {
        questionId: q.id,
        questionOrder: q.order,
        questionText: q.text,
        answer: answerKey,
        answerText: answerKey ? getOptionText(q, answerKey) : null,
        correctOption: correctOpt,
        correctText: getOptionText(q, correctOpt),
        isCorrect: resp?.isCorrect ?? null,
        scannedAt: resp?.scannedAt ? resp.scannedAt.toISOString() : null,
      };
    });

    const unansweredCount = isAbsent ? 0 : Math.max(0, totalQuestions - answeredCount);
    const scorePercent =
      !isAbsent && totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;

    return {
      studentId: student.id,
      fullName: student.fullName,
      markerId: student.markerId,
      isAbsent,
      correctCount,
      wrongCount,
      unansweredCount,
      answeredCount,
      scorePercent,
      answers,
    };
  });

  const presentRows = studentMatrix.filter((s) => !s.isAbsent);

  const questionStats: QuestionStat[] = session.quiz.questions.map((q) => {
    const optionTexts: Record<OptionKey, string> = {
      A: q.optionA,
      B: q.optionB,
      C: q.optionC,
      D: q.optionD,
    };

    const optionDistribution: Record<OptionKey, number> = { A: 0, B: 0, C: 0, D: 0 };
    const optionStudents: Record<OptionKey, StudentBrief[]> = {
      A: [],
      B: [],
      C: [],
      D: [],
    };

    const correctStudents: StudentBrief[] = [];
    const wrongStudents: WrongStudentItem[] = [];
    const unansweredStudents: StudentBrief[] = [];

    for (const st of presentStudents) {
      const resp = responseMap.get(`${st.id}_${q.id}`);
      const brief: StudentBrief = {
        studentId: st.id,
        fullName: st.fullName,
        markerId: st.markerId,
      };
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
          answerText: optionTexts[ans] ?? "",
        });
      }
    }

    const answeredCount = correctStudents.length + wrongStudents.length;
    const correctCount = correctStudents.length;
    const wrongCount = wrongStudents.length;
    const unansweredCount = unansweredStudents.length;
    const accuracyPercent =
      answeredCount > 0 ? Math.round((correctCount / answeredCount) * 100) : 0;

    let mostCommonMistake: { option: OptionKey; text: string; count: number } | null = null;
    for (const key of OPTION_KEYS) {
      if (key === q.correctOption) continue;
      const cnt = optionDistribution[key];
      if (cnt > 0 && (!mostCommonMistake || cnt > mostCommonMistake.count)) {
        mostCommonMistake = { option: key, text: optionTexts[key], count: cnt };
      }
    }

    const correctOpt = q.correctOption as OptionKey;
    return {
      questionId: q.id,
      order: q.order,
      text: q.text,
      options: optionTexts,
      correctOption: correctOpt,
      correctText: optionTexts[correctOpt],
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

  const participatedStudents = presentRows.filter((s) => s.answeredCount > 0).length;
  const avgScorePercent =
    totalStudents > 0
      ? Math.round(
          presentRows.reduce((acc, s) => acc + s.scorePercent, 0) / totalStudents
        )
      : 0;
  const presentResponses = session.responses.filter((r) => !absentSet.has(r.studentId));
  const totalResponses = presentResponses.length;
  const totalCorrect = presentResponses.filter((r) => r.isCorrect).length;
  const totalWrong = totalResponses - totalCorrect;

  const distribution = {
    excellent: presentRows.filter((s) => s.scorePercent >= 85).length,
    good: presentRows.filter((s) => s.scorePercent >= 70 && s.scorePercent < 85).length,
    needsWork: presentRows.filter((s) => s.scorePercent >= 50 && s.scorePercent < 70).length,
    critical: presentRows.filter((s) => s.scorePercent < 50).length,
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

  return {
    code: session.code,
    status: options?.statusOverride ?? session.status,
    createdAt: session.createdAt.toISOString(),
    expiresAt: getSessionExpiresAt(session.createdAt).toISOString(),
    closedAt: options?.closedAt ? options.closedAt.toISOString() : null,
    closeReason: options?.closeReason ?? null,
    isArchived: options?.isArchived ?? false,
    canEditAttendance: options?.canEditAttendance,
    className: session.class.name,
    quizTitle: session.quiz.title,
    quizSubject: session.quiz.subject,
    teacherId: session.teacher?.id ?? null,
    teacherName: session.teacher?.fullName ?? null,
    teacherSubject: session.teacher?.subject ?? null,
    totalQuestions,
    totalStudents,
    classTotalStudents,
    absentStudentIds: Array.from(absentSet),
    summary: {
      avgScorePercent,
      totalStudents,
      classTotalStudents,
      absentCount: absentStudentsBrief.length,
      absentStudents: absentStudentsBrief,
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
  };
}
