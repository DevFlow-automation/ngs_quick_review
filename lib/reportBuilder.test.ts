import test from "node:test";
import assert from "node:assert/strict";
import {
  buildSessionReport,
  getSessionExpiresAt,
  isSessionExpired,
  SESSION_TTL_MS,
  type SessionWithReportRelations,
} from "./reportBuilder";

test("session TTL is exactly 24 hours", () => {
  const start = new Date("2026-11-30T08:00:00.000Z");
  const exp = getSessionExpiresAt(start);
  assert.equal(exp.getTime() - start.getTime(), 24 * 60 * 60 * 1000);
  assert.equal(
    isSessionExpired(start, new Date(start.getTime() + SESSION_TTL_MS - 1)),
    false
  );
  assert.equal(
    isSessionExpired(start, new Date(start.getTime() + SESSION_TTL_MS)),
    true
  );
  assert.equal(
    isSessionExpired(start, new Date(start.getTime() + SESSION_TTL_MS + 60_000)),
    true
  );
});

test("buildSessionReport captures teacher, questions, options, and mistakes", () => {
  const startedAt = new Date("2026-11-30T08:00:00.000Z");
  const closedAt = new Date("2026-11-30T09:00:00.000Z");

  const sample: SessionWithReportRelations = {
    id: "sess_1",
    code: "ABC12",
    status: "FINISHED",
    createdAt: startedAt,
    class: {
      name: "8-А",
      students: [
        { id: "st1", fullName: "Алишер Каримов", markerId: 1 },
        { id: "st2", fullName: "Малика Усманова", markerId: 2 },
        { id: "st3", fullName: "Тимур Рахимов", markerId: 3 },
      ],
    },
    quiz: {
      title: "Квадратные уравнения",
      subject: "Алгебра",
      questions: [
        {
          id: "q1",
          order: 1,
          text: "Дискриминант x² - 5x + 6 = 0?",
          optionA: "1",
          optionB: "25",
          optionC: "-1",
          optionD: "49",
          correctOption: "A",
        },
        {
          id: "q2",
          order: 2,
          text: "Сумма корней x² - 7x + 10 = 0?",
          optionA: "-7",
          optionB: "10",
          optionC: "7",
          optionD: "-10",
          correctOption: "C",
        },
      ],
    },
    teacher: {
      id: "t1",
      fullName: "Анна Петрова",
      subject: "Математика",
    },
    responses: [
      {
        studentId: "st1",
        questionId: "q1",
        answer: "A",
        isCorrect: true,
        scannedAt: startedAt,
      },
      {
        studentId: "st1",
        questionId: "q2",
        answer: "C",
        isCorrect: true,
        scannedAt: startedAt,
      },
      {
        studentId: "st2",
        questionId: "q1",
        answer: "B",
        isCorrect: false,
        scannedAt: startedAt,
      },
      {
        studentId: "st2",
        questionId: "q2",
        answer: "C",
        isCorrect: true,
        scannedAt: startedAt,
      },
      {
        studentId: "st3",
        questionId: "q1",
        answer: "B",
        isCorrect: false,
        scannedAt: startedAt,
      },
    ],
  };

  const report = buildSessionReport(sample, {
    statusOverride: "FINISHED",
    closedAt,
    closeReason: "MANUAL",
    isArchived: true,
  });

  assert.equal(report.teacherName, "Анна Петрова");
  assert.equal(report.teacherSubject, "Математика");
  assert.equal(report.closeReason, "MANUAL");
  assert.equal(report.isArchived, true);
  assert.equal(report.summary.participatedStudents, 3);
  assert.equal(report.summary.totalCorrect, 3);
  assert.equal(report.summary.totalWrong, 2);
  assert.equal(report.summary.hardestQuestion?.order, 1);

  const q1 = report.questionStats[0];
  assert.equal(q1.correctCount, 1);
  assert.equal(q1.wrongCount, 2);
  assert.equal(q1.mostCommonMistake?.option, "B");
  assert.equal(q1.mostCommonMistake?.text, "25");
  assert.equal(q1.mostCommonMistake?.count, 2);
  assert.deepEqual(
    q1.wrongStudents.map((s) => s.fullName),
    ["Малика Усманова", "Тимур Рахимов"]
  );

  const q2 = report.questionStats[1];
  assert.equal(q2.unansweredStudents.length, 1);
  assert.equal(q2.unansweredStudents[0].fullName, "Тимур Рахимов");
});
