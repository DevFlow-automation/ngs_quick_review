"use client";

import { CheckCircle2, Globe, Lock, User, X } from "lucide-react";

export interface QuizDetailRecord {
  id: string;
  title: string;
  subject: string | null;
  isShared: boolean;
  createdAt: string;
  teacherName: string | null;
  teacherSubject: string | null;
  sessionsCount: number;
  questions: Array<{
    id: string;
    order: number;
    text: string;
    optionA: string;
    optionB: string;
    optionC: string;
    optionD: string;
    correctOption: "A" | "B" | "C" | "D";
  }>;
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

export function QuizPreviewModal({
  quiz,
  onClose,
}: {
  quiz: QuizDetailRecord;
  onClose: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-5 border-b border-slate-200 flex items-start justify-between gap-4 bg-slate-50/70">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
              {quiz.subject && (
                <span className="px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                  {quiz.subject}
                </span>
              )}
              {quiz.isShared ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <Globe className="w-3 h-3" /> Общий тест
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                  <Lock className="w-3 h-3" /> Личный тест
                </span>
              )}
              <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700">
                Вопросов: {quiz.questions.length}
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700">
                Запусков: {quiz.sessionsCount}
              </span>
            </div>

            <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 break-words">
              {quiz.title}
            </h2>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1 font-medium text-slate-800">
                <User className="w-3.5 h-3.5 text-indigo-600" />
                Автор:{" "}
                {quiz.teacherName
                  ? `${quiz.teacherName}${quiz.teacherSubject ? ` (${quiz.teacherSubject})` : ""}`
                  : "Не указан"}
              </span>
              <span>Создан: {formatDateRu(quiz.createdAt)}</span>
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

        <div className="flex-1 overflow-y-auto p-5 space-y-3 bg-slate-50">
          {quiz.questions.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
              В этом тесте нет вопросов.
            </div>
          ) : (
            quiz.questions.map((q) => {
              const opts = [
                { key: "A" as const, text: q.optionA },
                { key: "B" as const, text: q.optionB },
                { key: "C" as const, text: q.optionC },
                { key: "D" as const, text: q.optionD },
              ];
              return (
                <div
                  key={q.id}
                  className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-xs"
                >
                  <div className="flex items-start gap-2.5">
                    <span className="px-2 py-0.5 rounded-lg bg-indigo-50 text-indigo-700 font-bold text-xs shrink-0 mt-0.5">
                      #{q.order}
                    </span>
                    <div className="text-sm font-bold text-slate-900 break-words">
                      {q.text}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {opts.map((opt) => {
                      const isCorrect = opt.key === q.correctOption;
                      return (
                        <div
                          key={opt.key}
                          className={`rounded-xl border px-3 py-2 text-xs flex items-center justify-between gap-2 ${
                            isCorrect
                              ? "bg-emerald-50 border-emerald-300 text-emerald-950 font-semibold"
                              : "bg-slate-50 border-slate-200 text-slate-700"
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
                              {opt.key}
                            </span>
                            <span className="break-words">{opt.text}</span>
                          </div>
                          {isCorrect && (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 bg-white flex justify-end">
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
