"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  HelpCircle,
  ListChecks,
  User,
  Users,
  X,
  XCircle,
} from "lucide-react";
import {
  OPTION_KEYS,
  type SessionReportPayload,
} from "@/lib/reportBuilder";

export interface ArchiveDetailRecord {
  id: string;
  sessionCode: string;
  className: string;
  quizTitle: string;
  quizSubject: string | null;
  teacherName: string | null;
  teacherSubject: string | null;
  closeReason: string;
  startedAt: string;
  closedAt: string;
  reportData: SessionReportPayload;
}

function formatDateRu(iso?: string | null): string {
  if (!iso) return "—";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "—";
  return dt.toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getCloseReasonLabel(reason: string): string {
  switch (reason) {
    case "AUTO_24H":
      return "Автозакрытие через 24ч";
    case "MANUAL":
      return "Закрыта вручную";
    case "ARCHIVED_ON_DELETE":
      return "Сохранено при удалении";
    case "LEGACY":
      return "Импорт из истории";
    default:
      return "Завершена";
  }
}

function getScorePill(percent: number): string {
  if (percent >= 85) return "bg-emerald-100 text-emerald-800 border-emerald-200";
  if (percent >= 70) return "bg-sky-100 text-sky-800 border-sky-200";
  if (percent >= 50) return "bg-amber-100 text-amber-800 border-amber-200";
  return "bg-rose-100 text-rose-800 border-rose-200";
}

export function ArchiveDetailModal({
  record,
  onClose,
}: {
  record: ArchiveDetailRecord;
  onClose: () => void;
}) {
  const [view, setView] = useState<"questions" | "students">("questions");
  const [onlyMistakes, setOnlyMistakes] = useState(false);

  const report = record.reportData;
  const summary = report.summary;

  const absentCount =
    summary.absentCount ?? report.studentMatrix.filter((s) => s.isAbsent).length;

  const questions = onlyMistakes
    ? report.questionStats.filter((q) => q.wrongCount > 0)
    : report.questionStats;

  const students = [...report.studentMatrix]
    .filter((s) =>
      !onlyMistakes ? true : !s.isAbsent && (s.wrongCount > 0 || s.unansweredCount > 0)
    )
    .sort((a, b) => {
      const aAbs = a.isAbsent ? 1 : 0;
      const bAbs = b.isAbsent ? 1 : 0;
      if (aAbs !== bAbs) return aAbs - bAbs;
      return a.scorePercent - b.scorePercent || b.wrongCount - a.wrongCount;
    });

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-5 border-b border-slate-200 flex items-start justify-between gap-4 bg-slate-50/70">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
              <span className="px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                Класс {record.className}
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-slate-200/70 text-slate-700 font-mono">
                {record.sessionCode}
              </span>
              {record.quizSubject && (
                <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                  {record.quizSubject}
                </span>
              )}
              <span className="px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                {getCloseReasonLabel(record.closeReason)}
              </span>
            </div>

            <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 truncate">
              {record.quizTitle}
            </h2>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1 font-medium text-slate-800">
                <User className="w-3.5 h-3.5 text-indigo-600" />
                Провёл:{" "}
                {record.teacherName
                  ? `${record.teacherName}${record.teacherSubject ? ` (${record.teacherSubject})` : ""}`
                  : "Не указан (гостевой запуск)"}
              </span>
              <span>Запуск: {formatDateRu(record.startedAt)}</span>
              <span>Закрытие: {formatDateRu(record.closedAt)}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 transition shrink-0"
            aria-label="Закрыть"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* KPI strip */}
        <div className="px-5 py-3.5 border-b border-slate-200 grid grid-cols-2 sm:grid-cols-4 gap-3 bg-white">
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
            <div className="text-[11px] font-semibold uppercase text-slate-500">
              Средний балл
            </div>
            <div className="text-xl font-extrabold text-slate-900 mt-0.5">
              {summary.avgScorePercent}%
            </div>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
            <div className="text-[11px] font-semibold uppercase text-slate-500">
              Участие класса
            </div>
            <div className="text-xl font-extrabold text-slate-900 mt-0.5">
              {summary.participatedStudents} / {summary.totalStudents}
            </div>
            {absentCount > 0 && (
              <div className="text-[11px] text-slate-500 mt-0.5">
                Отсутствовали: {absentCount}
              </div>
            )}
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
            <div className="text-[11px] font-semibold uppercase text-slate-500">
              Верно / Ошибок
            </div>
            <div className="text-sm font-bold mt-1 flex items-center gap-2.5">
              <span className="text-emerald-700 inline-flex items-center gap-1">
                <CheckCircle2 className="w-4 h-4" /> {summary.totalCorrect}
              </span>
              <span className="text-rose-700 inline-flex items-center gap-1">
                <XCircle className="w-4 h-4" /> {summary.totalWrong}
              </span>
            </div>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
            <div className="text-[11px] font-semibold uppercase text-slate-500">
              Самый сложный вопрос
            </div>
            {summary.hardestQuestion ? (
              <div className="text-sm font-bold text-rose-700 mt-1">
                В{summary.hardestQuestion.order} ({summary.hardestQuestion.accuracyPercent}% верно)
              </div>
            ) : (
              <div className="text-sm text-slate-400 mt-1">Нет ответов</div>
            )}
          </div>
        </div>

        {/* Sub-nav */}
        <div className="px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-white">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setView("questions")}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition ${
                view === "questions"
                  ? "bg-indigo-600 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              <ListChecks className="w-4 h-4" />
              Вопросы и ошибки ({report.questionStats.length})
            </button>
            <button
              type="button"
              onClick={() => setView("students")}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition ${
                view === "students"
                  ? "bg-indigo-600 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              <Users className="w-4 h-4" />
              Ученики ({report.studentMatrix.length})
            </button>
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={onlyMistakes}
              onChange={(e) => setOnlyMistakes(e.target.checked)}
              className="rounded text-indigo-600"
            />
            Показать только с ошибками
          </label>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 bg-slate-50">
          {view === "questions" ? (
            questions.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
                По выбранному фильтру вопросов с ошибками нет.
              </div>
            ) : (
              questions.map((q) => (
                <div
                  key={q.questionId}
                  className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4 shadow-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1 flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 rounded-lg bg-indigo-50 text-indigo-700 font-bold text-xs">
                          Вопрос #{q.order}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-lg text-xs font-bold ${
                            q.accuracyPercent >= 70
                              ? "bg-emerald-100 text-emerald-800"
                              : q.accuracyPercent >= 40
                              ? "bg-amber-100 text-amber-800"
                              : "bg-rose-100 text-rose-800"
                          }`}
                        >
                          {q.accuracyPercent}% верно ({q.correctCount}/{q.answeredCount})
                        </span>
                        {q.wrongCount > 0 && (
                          <span className="text-xs font-semibold text-rose-600">
                            Ошибок: {q.wrongCount}
                          </span>
                        )}
                      </div>
                      <h3 className="text-sm sm:text-base font-bold text-slate-900">
                        {q.text}
                      </h3>
                    </div>
                  </div>

                  {/* Options A/B/C/D */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {OPTION_KEYS.map((key) => {
                      const isCorrect = key === q.correctOption;
                      const cnt = q.optionDistribution[key] ?? 0;
                      const pct =
                        q.answeredCount > 0 ? Math.round((cnt / q.answeredCount) * 100) : 0;
                      return (
                        <div
                          key={key}
                          className={`rounded-xl border px-3 py-2 text-xs flex items-center justify-between gap-2 ${
                            isCorrect
                              ? "bg-emerald-50 border-emerald-300 text-emerald-950"
                              : cnt > 0
                              ? "bg-rose-50/50 border-rose-200 text-slate-800"
                              : "bg-slate-50 border-slate-200 text-slate-600"
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`w-6 h-6 rounded-md font-bold flex items-center justify-center shrink-0 ${
                                isCorrect
                                  ? "bg-emerald-600 text-white"
                                  : "bg-slate-200 text-slate-700"
                              }`}
                            >
                              {key}
                            </span>
                            <span className="font-medium break-words">
                              {q.options[key]}
                            </span>
                          </div>
                          <span className="font-mono font-bold shrink-0">
                            {cnt} ({pct}%)
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  {q.mostCommonMistake && (
                    <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2 text-xs text-amber-900 flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                      <span>
                        Самая частая ошибка: вариант{" "}
                        <strong>{q.mostCommonMistake.option}</strong> («
                        {q.mostCommonMistake.text}») — выбрали{" "}
                        <strong>{q.mostCommonMistake.count}</strong> уч.
                      </span>
                    </div>
                  )}

                  {/* Who made mistakes */}
                  {q.wrongStudents.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-xs font-bold text-rose-700 flex items-center gap-1.5">
                        <XCircle className="w-3.5 h-3.5" />
                        Ошиблись ({q.wrongStudents.length}):
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {q.wrongStudents.map((st) => (
                          <span
                            key={st.studentId}
                            className="px-2.5 py-1 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-900"
                          >
                            <span className="font-mono text-rose-600 mr-1">
                              #{st.markerId}
                            </span>
                            <span className="font-semibold">{st.fullName}</span>
                            <span className="text-rose-700 ml-1">
                              → {st.answer}
                            </span>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {q.unansweredStudents.length > 0 && (
                    <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5">
                      <HelpCircle className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>Не ответили ({q.unansweredStudents.length}):</span>
                      {q.unansweredStudents.map((st) => (
                        <span
                          key={st.studentId}
                          className="px-2 py-0.5 rounded bg-slate-100 text-slate-600"
                        >
                          #{st.markerId} {st.fullName}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )
          ) : students.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
              Учеников по выбранному фильтру нет.
            </div>
          ) : (
            students.map((st) => {
              if (st.isAbsent) {
                return (
                  <div
                    key={st.studentId}
                    className="bg-slate-50/80 rounded-2xl border border-slate-200 border-dashed p-4 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="px-2 py-0.5 rounded-lg bg-slate-200/70 font-mono text-xs font-bold text-slate-500">
                        #{st.markerId}
                      </span>
                      <span className="font-bold text-slate-500 line-through text-sm">
                        {st.fullName}
                      </span>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full border border-slate-300 bg-slate-100 text-slate-600 text-xs font-bold">
                      Отсутствовал
                    </span>
                  </div>
                );
              }
              const mistakes = st.answers.filter((a) => a.isCorrect === false);
              const missed = st.answers.filter((a) => a.answer === null);
              return (
                <div
                  key={st.studentId}
                  className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="px-2 py-0.5 rounded-lg bg-slate-100 font-mono text-xs font-bold text-slate-700">
                        #{st.markerId}
                      </span>
                      <span className="font-bold text-slate-900 text-sm">
                        {st.fullName}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-xs">
                      <span className="text-emerald-700 font-semibold">
                        Верно: {st.correctCount}
                      </span>
                      <span className="text-rose-700 font-semibold">
                        Ошибок: {st.wrongCount}
                      </span>
                      {st.unansweredCount > 0 && (
                        <span className="text-slate-500">
                          Пропущено: {st.unansweredCount}
                        </span>
                      )}
                      <span
                        className={`px-2.5 py-0.5 rounded-full border font-extrabold ${getScorePill(
                          st.scorePercent
                        )}`}
                      >
                        {st.scorePercent}%
                      </span>
                    </div>
                  </div>

                  {mistakes.length > 0 && (
                    <div className="space-y-1.5 pt-1 border-t border-slate-100">
                      {mistakes.map((m) => (
                        <div
                          key={m.questionId}
                          className="rounded-xl bg-rose-50/60 border border-rose-200/70 px-3 py-2 text-xs space-y-0.5"
                        >
                          <div className="font-semibold text-slate-900">
                            В{m.questionOrder}. {m.questionText}
                          </div>
                          <div className="flex flex-wrap gap-x-4 gap-y-0.5">
                            <span className="text-rose-700">
                              Выбрал: <strong>{m.answer}</strong> ({m.answerText})
                            </span>
                            <span className="text-emerald-700">
                              Правильно: <strong>{m.correctOption}</strong> ({m.correctText})
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {mistakes.length === 0 && missed.length === 0 && (
                    <div className="text-xs text-emerald-700 font-medium">
                      Все вопросы решены верно!
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3">
          <Link
            href={`/report/${record.sessionCode}`}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-semibold transition"
          >
            <ExternalLink className="w-4 h-4" />
            Открыть полную страницу отчёта (графики, матрица, печать)
          </Link>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-100 text-xs sm:text-sm font-medium transition"
          >
            Закрыть
          </button>
        </div>
      </div>
    </div>
  );
}
