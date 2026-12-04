"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Filter,
  HelpCircle,
  LayoutGrid,
  ListChecks,
  Monitor,
  Printer,
  RotateCcw,
  ScanLine,
  Search,
  Users,
  UserX,
  X,
  XCircle,
} from "lucide-react";

type OptionKey = "A" | "B" | "C" | "D";
const OPTION_KEYS: OptionKey[] = ["A", "B", "C", "D"];

interface StudentBrief {
  studentId: string;
  fullName: string;
  markerId: number;
}

interface WrongStudentItem extends StudentBrief {
  answer: OptionKey;
  answerText: string;
}

interface QuestionStat {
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

interface StudentAnswerDetail {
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

interface StudentRow {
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

interface ReportSummary {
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

interface ReportData {
  code: string;
  status?: "ACTIVE" | "FINISHED";
  createdAt?: string;
  closedAt?: string | null;
  closeReason?: string | null;
  isArchived?: boolean;
  className: string;
  quizTitle: string;
  quizSubject?: string | null;
  teacherName?: string | null;
  teacherSubject?: string | null;
  totalQuestions: number;
  totalStudents?: number;
  classTotalStudents?: number;
  absentStudentIds?: string[];
  canEditAttendance?: boolean;
  summary: ReportSummary;
  studentMatrix: StudentRow[];
  questionStats: QuestionStat[];
}

type ViewTab = "questions" | "students" | "matrix";
type ScoreBand = "all" | "excellent" | "good" | "needsWork" | "critical" | "gaps" | "absent";
type StudentSort = "score_asc" | "score_desc" | "marker_asc" | "name_asc";

function getScoreBadgeClass(percent: number): string {
  if (percent >= 85) return "bg-emerald-100 text-emerald-800 border-emerald-200";
  if (percent >= 70) return "bg-sky-100 text-sky-800 border-sky-200";
  if (percent >= 50) return "bg-amber-100 text-amber-800 border-amber-200";
  return "bg-rose-100 text-rose-800 border-rose-200";
}

function getAccuracyBarColor(percent: number): string {
  if (percent >= 70) return "bg-emerald-500";
  if (percent >= 40) return "bg-amber-500";
  return "bg-rose-500";
}

function getAccuracyPillClass(percent: number): string {
  if (percent >= 70) return "bg-emerald-100 text-emerald-800";
  if (percent >= 40) return "bg-amber-100 text-amber-800";
  return "bg-rose-100 text-rose-800";
}

function getBandLabel(percent: number): string {
  if (percent >= 85) return "Отлично";
  if (percent >= 70) return "Хорошо";
  if (percent >= 50) return "Есть пробелы";
  return "Нужна помощь";
}

function matchesBand(st: StudentRow, band: ScoreBand): boolean {
  if (band === "all") return true;
  if (band === "absent") return Boolean(st.isAbsent);
  if (st.isAbsent) return false;
  if (band === "excellent") return st.scorePercent >= 85;
  if (band === "good") return st.scorePercent >= 70 && st.scorePercent < 85;
  if (band === "needsWork") return st.scorePercent >= 50 && st.scorePercent < 70;
  if (band === "critical") return st.scorePercent < 50;
  if (band === "gaps") return st.scorePercent < 70;
  return true;
}

function formatDateRu(iso?: string): string {
  if (!iso) return "";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "";
  return dt.toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function CircularGauge({ percent }: { percent: number }) {
  const safe = Math.max(0, Math.min(100, percent));
  const r = 28;
  const c = 2 * Math.PI * r;
  const offset = c - (safe / 100) * c;
  const strokeColor =
    safe >= 70 ? "#10b981" : safe >= 50 ? "#f59e0b" : "#f43f5e";

  return (
    <div className="relative w-16 h-16 shrink-0 flex items-center justify-center">
      <svg className="w-16 h-16 -rotate-90" viewBox="0 0 68 68">
        <circle cx="34" cy="34" r={r} fill="none" stroke="#e2e8f0" strokeWidth="6" />
        <circle
          cx="34"
          cy="34"
          r={r}
          fill="none"
          stroke={strokeColor}
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
          className="transition-all duration-700"
        />
      </svg>
      <span className="absolute text-sm font-extrabold text-slate-900">{safe}%</span>
    </div>
  );
}

function ReportContent() {
  const { code } = useParams<{ code: string }>();
  const [report, setReport] = useState<ReportData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<ViewTab>("questions");
  const [onlyProblemQuestions, setOnlyProblemQuestions] = useState(false);
  const [selectedQuestionId, setSelectedQuestionId] = useState<string | null>(null);

  const [searchStudent, setSearchStudent] = useState("");
  const [scoreBand, setScoreBand] = useState<ScoreBand>("all");
  const [studentSort, setStudentSort] = useState<StudentSort>("score_asc");
  const [expandedStudents, setExpandedStudents] = useState<Record<string, boolean>>({});
  const [onlyErrorsInStudentCard, setOnlyErrorsInStudentCard] = useState(false);
  const [updatingAbsentId, setUpdatingAbsentId] = useState<string | null>(null);

  const [inspectedCell, setInspectedCell] = useState<{
    student: StudentRow;
    answer: StudentAnswerDetail;
  } | null>(null);

  async function fetchReportData(initExpand = false) {
    if (!code) return;
    try {
      const r = await fetch(`/api/sessions/${code}/report`, { cache: "no-store" });
      if (!r.ok) {
        const errJson = await r.json().catch(() => ({}));
        throw new Error(errJson.error || "Не удалось загрузить отчёт");
      }
      const d: ReportData = await r.json();
      setReport(d);
      setError(null);
      if (initExpand) {
        // По умолчанию раскрываем присутствующих учеников с ошибками (до 3 первых)
        const initialExpanded: Record<string, boolean> = {};
        d.studentMatrix
          .filter((s) => !s.isAbsent && (s.wrongCount > 0 || s.unansweredCount > 0))
          .sort((a, b) => a.scorePercent - b.scorePercent)
          .slice(0, 3)
          .forEach((s) => {
            initialExpanded[s.studentId] = true;
          });
        setExpandedStudents(initialExpanded);
      }
    } catch (err) {
      setError((err as Error).message);
    }
  }

  useEffect(() => {
    void fetchReportData(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  async function handleToggleAbsentInReport(studentId: string) {
    if (!code || !report?.canEditAttendance) return;
    setUpdatingAbsentId(studentId);
    try {
      const res = await fetch(`/api/sessions/${code}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ toggleAbsentStudentId: studentId }),
      });
      if (res.ok) {
        await fetchReportData(false);
      }
    } finally {
      setUpdatingAbsentId(null);
    }
  }

  const filteredQuestions = useMemo(() => {
    if (!report) return [];
    return report.questionStats.filter((q) => {
      if (selectedQuestionId && q.questionId !== selectedQuestionId) return false;
      if (onlyProblemQuestions && q.accuracyPercent >= 70) return false;
      return true;
    });
  }, [report, onlyProblemQuestions, selectedQuestionId]);

  const filteredStudents = useMemo(() => {
    if (!report) return [];
    const q = searchStudent.trim().toLowerCase();
    const list = report.studentMatrix.filter((st) => {
      if (!matchesBand(st, scoreBand)) return false;
      if (q) {
        const matchName = st.fullName.toLowerCase().includes(q);
        const matchId = `#${st.markerId}`.includes(q) || String(st.markerId) === q;
        if (!matchName && !matchId) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      const aAbs = a.isAbsent ? 1 : 0;
      const bAbs = b.isAbsent ? 1 : 0;
      if (aAbs !== bAbs) return aAbs - bAbs;
      if (studentSort === "score_asc")
        return a.scorePercent - b.scorePercent || b.wrongCount - a.wrongCount || a.markerId - b.markerId;
      if (studentSort === "score_desc")
        return b.scorePercent - a.scorePercent || a.markerId - b.markerId;
      if (studentSort === "name_asc") return a.fullName.localeCompare(b.fullName, "ru");
      return a.markerId - b.markerId;
    });
  }, [report, searchStudent, scoreBand, studentSort]);

  function handleExportCsv() {
    if (!report) return;
    const escapeCsv = (val: string | number) => {
      const s = String(val ?? "");
      if (/[";,\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
      return s;
    };

    const headers = [
      "Карточка",
      "Ученик",
      "Верно",
      "Ошибок",
      "Пропущено",
      "Итог (%)",
      ...report.questionStats.map((q) => `В${q.order} (верно: ${q.correctOption})`),
      "Ошибочные вопросы (детали)",
    ];

    const rows = report.studentMatrix.map((st) => {
      if (st.isAbsent) {
        return [
          `#${st.markerId}`,
          st.fullName,
          "—",
          "—",
          "—",
          "Отсутствовал",
          ...st.answers.map(() => "отсутствовал"),
          "Отсутствовал на уроке",
        ]
          .map(escapeCsv)
          .join(";");
      }

      const mistakeDetails = st.answers
        .filter((a) => a.isCorrect === false)
        .map(
          (a) =>
            `В${a.questionOrder}: выбрал ${a.answer} (${a.answerText ?? ""}) вместо ${a.correctOption} (${a.correctText})`
        )
        .join(" | ");

      return [
        `#${st.markerId}`,
        st.fullName,
        st.correctCount,
        st.wrongCount,
        st.unansweredCount,
        `${st.scorePercent}%`,
        ...st.answers.map((a) =>
          a.answer
            ? `${a.answer} (${a.isCorrect ? "верно" : "ошибка"})`
            : "нет ответа"
        ),
        mistakeDetails || "Без ошибок",
      ]
        .map(escapeCsv)
        .join(";");
    });

    const csv = "\uFEFF" + [headers.map(escapeCsv).join(";"), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `report_${report.code}_${report.className}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function jumpToQuestion(questionId: string) {
    setActiveTab("questions");
    setOnlyProblemQuestions(false);
    setSelectedQuestionId((prev) => (prev === questionId ? null : questionId));
  }

  function toggleStudentExpand(studentId: string) {
    setExpandedStudents((prev) => ({ ...prev, [studentId]: !prev[studentId] }));
  }

  function expandAllWithErrors() {
    if (!report) return;
    const next: Record<string, boolean> = {};
    report.studentMatrix.forEach((s) => {
      if (!s.isAbsent && (s.wrongCount > 0 || s.unansweredCount > 0)) next[s.studentId] = true;
    });
    setExpandedStudents(next);
  }

  if (error) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white rounded-2xl border border-slate-200 p-8 max-w-md text-center space-y-3 shadow-sm">
          <AlertTriangle className="w-10 h-10 text-rose-500 mx-auto" />
          <h1 className="text-lg font-bold text-slate-900">Ошибка загрузки отчёта</h1>
          <p className="text-sm text-slate-500">{error}</p>
          <Link
            href="/"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-medium"
          >
            <ArrowLeft className="w-4 h-4" /> Вернуться на главную
          </Link>
        </div>
      </div>
    );
  }

  if (!report) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-slate-500 text-sm">
        Формирование подробного отчёта...
      </div>
    );
  }

  const { summary } = report;
  const absentCount =
    summary.absentCount ?? report.studentMatrix.filter((s) => s.isAbsent).length;
  const distTotal = Math.max(1, summary.totalStudents);
  const distSegments: Array<{
    key: ScoreBand;
    label: string;
    range: string;
    count: number;
    color: string;
    pill: string;
  }> = [
    {
      key: "excellent",
      label: "Отлично",
      range: "85–100%",
      count: summary.distribution.excellent,
      color: "bg-emerald-500",
      pill: "bg-emerald-50 text-emerald-800 border-emerald-200",
    },
    {
      key: "good",
      label: "Хорошо",
      range: "70–84%",
      count: summary.distribution.good,
      color: "bg-sky-500",
      pill: "bg-sky-50 text-sky-800 border-sky-200",
    },
    {
      key: "needsWork",
      label: "Есть пробелы",
      range: "50–69%",
      count: summary.distribution.needsWork,
      color: "bg-amber-500",
      pill: "bg-amber-50 text-amber-800 border-amber-200",
    },
    {
      key: "critical",
      label: "Нужна помощь",
      range: "< 50%",
      count: summary.distribution.critical,
      color: "bg-rose-500",
      pill: "bg-rose-50 text-rose-800 border-rose-200",
    },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <style jsx global>{`
        @media print {
          .no-print {
            display: none !important;
          }
          body {
            background: #ffffff !important;
          }
        }
      `}</style>

      <div className="p-4 sm:p-6 md:p-8 max-w-7xl mx-auto space-y-6">
        {/* Шапка */}
        <header className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
              <span className="px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                Класс {report.className}
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 font-mono">
                Код: {report.code}
              </span>
              {report.quizSubject && (
                <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600">
                  {report.quizSubject}
                </span>
              )}
              {report.status === "FINISHED" ? (
                <span className="px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                  {report.closeReason === "AUTO_24H"
                    ? "Завершена (авто 24ч)"
                    : report.isArchived
                    ? "Архив"
                    : "Завершена"}
                </span>
              ) : (
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                  Активна
                </span>
              )}
              {report.createdAt && (
                <span className="text-slate-400">{formatDateRu(report.createdAt)}</span>
              )}
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900">
              {report.quizTitle} — Подробный разбор результатов
            </h1>
            {report.teacherName && (
              <p className="text-xs text-slate-500">
                Учитель: {report.teacherName}
                {report.teacherSubject ? ` (${report.teacherSubject})` : ""}
              </p>
            )}
          </div>

          <div className="no-print flex flex-wrap items-center gap-2">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm font-medium hover:bg-slate-100 transition"
            >
              <ArrowLeft className="w-4 h-4" /> Главная
            </Link>
            {!report.isArchived && report.status !== "FINISHED" && (
              <>
                <Link
                  href={`/board/${report.code}`}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm font-medium hover:bg-slate-100 transition"
                >
                  <Monitor className="w-4 h-4" /> На доску
                </Link>
                <Link
                  href={`/scan/${report.code}`}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-xs sm:text-sm font-medium hover:bg-indigo-700 transition"
                >
                  <ScanLine className="w-4 h-4" /> К сканеру
                </Link>
              </>
            )}
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-medium hover:bg-emerald-700 transition"
            >
              <Download className="w-4 h-4" /> Excel (CSV)
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs sm:text-sm font-medium hover:bg-slate-800 transition"
            >
              <Printer className="w-4 h-4" /> Печать
            </button>
          </div>
        </header>

        {/* Сводные KPI-карточки */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex items-center gap-4">
            <CircularGauge percent={summary.avgScorePercent} />
            <div className="min-w-0">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Средний балл класса
              </div>
              <div className="text-lg font-extrabold text-slate-900 mt-0.5">
                {getBandLabel(summary.avgScorePercent)}
              </div>
              <div className="text-xs text-slate-500">
                Верных ответов: {summary.totalCorrect} из {summary.totalResponses}
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
              <span>Участие класса</span>
              <Users className="w-4 h-4 text-indigo-500" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-extrabold text-slate-900">
                {summary.participatedStudents} / {summary.totalStudents}
              </span>
              <span className="text-xs text-slate-500">
                {absentCount > 0 ? "присутствующих" : "учеников"}
              </span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium">
              <span className="text-emerald-700 inline-flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> {summary.totalCorrect} верно
              </span>
              <span className="text-rose-700 inline-flex items-center gap-1">
                <XCircle className="w-3.5 h-3.5" /> {summary.totalWrong} ошибок
              </span>
              {absentCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("students");
                    setScoreBand("absent");
                  }}
                  className="text-slate-600 hover:text-indigo-700 underline decoration-dotted underline-offset-2"
                >
                  н/б: {absentCount}
                </button>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              if (summary.hardestQuestion) jumpToQuestion(summary.hardestQuestion.questionId);
            }}
            className="text-left bg-white rounded-2xl border border-slate-200 hover:border-rose-300 p-4 shadow-sm flex flex-col justify-between transition"
          >
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
              <span>Самый сложный вопрос</span>
              <AlertTriangle className="w-4 h-4 text-rose-500" />
            </div>
            {summary.hardestQuestion ? (
              <>
                <div className="mt-2 flex items-center gap-2">
                  <span className="text-2xl font-extrabold text-rose-600">
                    В{summary.hardestQuestion.order}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 text-xs font-bold">
                    {summary.hardestQuestion.accuracyPercent}% верно
                  </span>
                  <span className="text-xs text-slate-500">
                    ({summary.hardestQuestion.wrongCount} ош.)
                  </span>
                </div>
                <p className="text-xs text-slate-600 line-clamp-1 mt-1">
                  {summary.hardestQuestion.text}
                </p>
              </>
            ) : (
              <div className="text-sm text-slate-400 mt-3">Нет данных</div>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab("students");
              setScoreBand("gaps");
              expandAllWithErrors();
            }}
            className="text-left bg-white rounded-2xl border border-slate-200 hover:border-amber-300 p-4 shadow-sm flex flex-col justify-between transition"
          >
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
              <span>Ученики с пробелами (&lt;70%)</span>
              <Filter className="w-4 h-4 text-amber-500" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span
                className={`text-2xl font-extrabold ${
                  summary.gapsCount > 0 ? "text-amber-600" : "text-emerald-600"
                }`}
              >
                {summary.gapsCount}
              </span>
              <span className="text-xs text-slate-500">
                из {summary.totalStudents} учеников
              </span>
            </div>
            <div className="text-xs font-semibold text-indigo-600 mt-1">
              {summary.gapsCount > 0
                ? "Нажмите, чтобы открыть их ошибки →"
                : "Весь класс усвоил тему отлично!"}
            </div>
          </button>
        </section>

        {/* Графики: Точность по вопросам + Распределение класса */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* График 1: Столбчатая диаграмма по вопросам */}
          <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200 p-5 shadow-sm flex flex-col justify-between gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-bold text-base text-slate-900 flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-indigo-600" />
                  График понимания по вопросам
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Нажмите на любой столбец, чтобы сразу увидеть, кто и какую ошибку допустил
                </p>
              </div>
              {selectedQuestionId && (
                <button
                  type="button"
                  onClick={() => setSelectedQuestionId(null)}
                  className="text-xs font-semibold text-indigo-600 hover:underline inline-flex items-center gap-1"
                >
                  <X className="w-3.5 h-3.5" /> Показать все вопросы
                </button>
              )}
            </div>

            <div className="relative pt-4 pb-1">
              {/* Горизонтальная линия порога 70% */}
              <div
                className="absolute left-0 right-0 border-t border-dashed border-slate-300 pointer-events-none flex justify-end"
                style={{ bottom: "calc(2.25rem + 70% * 0.72)" }}
              >
                <span className="text-[10px] font-mono text-slate-400 bg-white px-1 -mt-2">
                  Порог 70%
                </span>
              </div>

              <div className="grid grid-flow-col auto-cols-fr gap-3 items-end h-44 px-1">
                {report.questionStats.map((q) => {
                  const isSelected = selectedQuestionId === q.questionId;
                  const barHeight = Math.max(8, q.accuracyPercent);
                  return (
                    <button
                      key={q.questionId}
                      type="button"
                      onClick={() => jumpToQuestion(q.questionId)}
                      title={`Вопрос #${q.order}: ${q.text}\nВерно: ${q.correctCount}/${q.answeredCount} (${q.accuracyPercent}%)`}
                      className={`group flex flex-col items-center justify-end h-full gap-1.5 rounded-xl px-1 py-1 transition ${
                        isSelected ? "bg-indigo-50 ring-2 ring-indigo-500" : "hover:bg-slate-50"
                      }`}
                    >
                      <span
                        className={`text-xs font-extrabold font-mono ${
                          q.accuracyPercent >= 70
                            ? "text-emerald-700"
                            : q.accuracyPercent >= 40
                            ? "text-amber-700"
                            : "text-rose-700"
                        }`}
                      >
                        {q.accuracyPercent}%
                      </span>
                      <div className="w-full max-w-[52px] h-28 bg-slate-100 rounded-xl flex items-end overflow-hidden p-0.5">
                        <div
                          className={`w-full rounded-lg transition-all duration-500 ${getAccuracyBarColor(
                            q.accuracyPercent
                          )} group-hover:opacity-90`}
                          style={{ height: `${barHeight}%` }}
                        />
                      </div>
                      <div className="text-center leading-tight">
                        <div className="text-xs font-bold text-slate-800">В{q.order}</div>
                        <div className="text-[10px] text-slate-400 font-mono">
                          {q.wrongCount > 0 ? `${q.wrongCount} ош.` : "0 ош."}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* График 2: Распределение учеников по уровням */}
          <div className="lg:col-span-5 bg-white rounded-3xl border border-slate-200 p-5 shadow-sm flex flex-col justify-between gap-4">
            <div>
              <h2 className="font-bold text-base text-slate-900">
                Распределение результатов класса
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Нажмите на группу, чтобы отфильтровать список учеников
              </p>
            </div>

            {/* Сегментированный стек-бар */}
            <div className="space-y-3">
              <div className="w-full h-7 rounded-2xl bg-slate-100 overflow-hidden flex p-0.5 gap-0.5">
                {distSegments.map((seg) => {
                  if (seg.count === 0) return null;
                  const pct = (seg.count / distTotal) * 100;
                  return (
                    <button
                      key={seg.key}
                      type="button"
                      onClick={() => {
                        setActiveTab("students");
                        setScoreBand(seg.key);
                      }}
                      title={`${seg.label} (${seg.range}): ${seg.count} уч.`}
                      style={{ width: `${pct}%` }}
                      className={`${seg.color} h-full first:rounded-l-xl last:rounded-r-xl flex items-center justify-center text-[11px] font-extrabold text-white hover:opacity-90 transition`}
                    >
                      {pct >= 12 ? seg.count : ""}
                    </button>
                  );
                })}
              </div>

              {/* 4 плитки легенды */}
              <div className="grid grid-cols-2 gap-2.5">
                {distSegments.map((seg) => {
                  const pct = Math.round((seg.count / distTotal) * 100);
                  const active = scoreBand === seg.key && activeTab === "students";
                  return (
                    <button
                      key={seg.key}
                      type="button"
                      onClick={() => {
                        setActiveTab("students");
                        setScoreBand(scoreBand === seg.key ? "all" : seg.key);
                      }}
                      className={`p-3 rounded-2xl border text-left transition ${seg.pill} ${
                        active ? "ring-2 ring-indigo-600" : "hover:brightness-95"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold">{seg.label}</span>
                        <span className="text-[11px] font-mono opacity-75">{seg.range}</span>
                      </div>
                      <div className="mt-1 flex items-baseline justify-between">
                        <span className="text-lg font-extrabold">{seg.count} уч.</span>
                        <span className="text-xs font-mono font-bold">{pct}%</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* Навигация по 3 режимам подробного разбора */}
        <nav className="no-print flex flex-wrap items-center justify-between gap-3 bg-white rounded-2xl border border-slate-200 p-2 shadow-sm">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActiveTab("questions")}
              className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition ${
                activeTab === "questions"
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <ListChecks className="w-4 h-4" />
              <span>Разбор по вопросам ({report.questionStats.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("students")}
              className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition ${
                activeTab === "students"
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <Users className="w-4 h-4" />
              <span>Разбор по ученикам ({report.studentMatrix.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("matrix")}
              className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition ${
                activeTab === "matrix"
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <LayoutGrid className="w-4 h-4" />
              <span>Матрица ответов</span>
            </button>
          </div>

          {activeTab === "questions" && (
            <label className="flex items-center gap-2 text-xs sm:text-sm font-medium text-slate-700 px-3 cursor-pointer">
              <input
                type="checkbox"
                checked={onlyProblemQuestions}
                onChange={(e) => setOnlyProblemQuestions(e.target.checked)}
                className="rounded text-indigo-600"
              />
              <span>Только сложные вопросы (&lt; 70%)</span>
            </label>
          )}
        </nav>

        {/* ==================== ВКЛАДКА 1: ДЕТАЛЬНЫЙ РАЗБОР ПО ВОПРОСАМ ==================== */}
        {activeTab === "questions" && (
          <section className="space-y-4">
            {filteredQuestions.length === 0 ? (
              <div className="bg-white rounded-3xl border border-slate-200 p-10 text-center text-sm text-slate-500">
                По выбранному фильтру вопросов нет.{" "}
                <button
                  type="button"
                  onClick={() => {
                    setOnlyProblemQuestions(false);
                    setSelectedQuestionId(null);
                  }}
                  className="text-indigo-600 font-semibold hover:underline"
                >
                  Показать все вопросы
                </button>
              </div>
            ) : (
              filteredQuestions.map((q) => {
                const denom = Math.max(1, q.answeredCount);
                return (
                  <article
                    key={q.questionId}
                    className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-sm space-y-5"
                  >
                    {/* Заголовок вопроса */}
                    <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2.5 py-0.5 rounded-lg bg-slate-900 text-white text-xs font-bold">
                            Вопрос #{q.order}
                          </span>
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-xs font-extrabold ${getAccuracyPillClass(
                              q.accuracyPercent
                            )}`}
                          >
                            {q.accuracyPercent}% верно ({q.correctCount} из {q.answeredCount})
                          </span>
                          {q.wrongCount > 0 && (
                            <span className="px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-xs font-bold">
                              Ошиблись: {q.wrongCount} уч.
                            </span>
                          )}
                          {q.unansweredCount > 0 && (
                            <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-xs font-semibold">
                              Не ответили: {q.unansweredCount}
                            </span>
                          )}
                        </div>
                        <h3 className="text-base sm:text-lg font-bold text-slate-900 leading-snug">
                          {q.text}
                        </h3>
                      </div>

                      {q.mostCommonMistake && (
                        <div className="shrink-0 px-3.5 py-2 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-900 max-w-sm">
                          <div className="font-bold text-rose-700">
                            Частая ошибка ({q.mostCommonMistake.count} уч.):
                          </div>
                          <div className="mt-0.5">
                            Выбрали <strong>{q.mostCommonMistake.option}</strong> —{" "}
                            {q.mostCommonMistake.text}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Распределение ответов A/B/C/D с поимёнными списками */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {OPTION_KEYS.map((key) => {
                        const count = q.optionDistribution[key] || 0;
                        const pct = Math.round((count / denom) * 100);
                        const isRight = key === q.correctOption;
                        const chosenStudents = q.optionStudents[key] || [];

                        return (
                          <div
                            key={key}
                            className={`rounded-2xl border p-3.5 space-y-2.5 ${
                              isRight
                                ? "bg-emerald-50/70 border-emerald-300"
                                : count > 0
                                ? "bg-rose-50/50 border-rose-200"
                                : "bg-slate-50/60 border-slate-200"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-start gap-2.5 min-w-0">
                                <span
                                  className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-extrabold shrink-0 ${
                                    isRight
                                      ? "bg-emerald-600 text-white"
                                      : count > 0
                                      ? "bg-rose-600 text-white"
                                      : "bg-slate-200 text-slate-600"
                                  }`}
                                >
                                  {key}
                                </span>
                                <div className="min-w-0">
                                  <div className="text-sm font-semibold text-slate-900 leading-snug">
                                    {q.options[key]}
                                  </div>
                                  {isRight && (
                                    <span className="text-[11px] font-bold text-emerald-700">
                                      ✓ Правильный ответ
                                    </span>
                                  )}
                                </div>
                              </div>
                              <span className="text-xs font-mono font-bold text-slate-700 shrink-0">
                                {count} уч. ({pct}%)
                              </span>
                            </div>

                            {/* Полоска распределения */}
                            <div className="w-full h-2 rounded-full bg-white/80 overflow-hidden border border-black/5">
                              <div
                                className={`h-full rounded-full transition-all duration-500 ${
                                  isRight ? "bg-emerald-500" : "bg-rose-400"
                                }`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>

                            {/* Кто выбрал этот вариант */}
                            {chosenStudents.length > 0 ? (
                              <div className="flex flex-wrap gap-1.5 pt-0.5">
                                {chosenStudents.map((st) => (
                                  <span
                                    key={st.studentId}
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-semibold border ${
                                      isRight
                                        ? "bg-white text-emerald-900 border-emerald-200"
                                        : "bg-white text-rose-900 border-rose-200"
                                    }`}
                                  >
                                    <span className="font-mono opacity-60">#{st.markerId}</span>
                                    <span>{st.fullName}</span>
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <div className="text-[11px] text-slate-400">Никто не выбрал</div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Явная сводка ошибок и не ответивших */}
                    {(q.wrongStudents.length > 0 || q.unansweredStudents.length > 0) && (
                      <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-start justify-between gap-3 text-xs">
                        {q.wrongStudents.length > 0 && (
                          <div className="space-y-1.5 flex-1">
                            <div className="font-bold text-rose-700 flex items-center gap-1.5">
                              <XCircle className="w-4 h-4 shrink-0" />
                              <span>Кто ошибся на вопросе #{q.order}:</span>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {q.wrongStudents.map((ws) => (
                                <button
                                  key={ws.studentId}
                                  type="button"
                                  onClick={() => {
                                    setActiveTab("students");
                                    setScoreBand("all");
                                    setSearchStudent(ws.fullName);
                                    setExpandedStudents({ [ws.studentId]: true });
                                  }}
                                  className="px-2.5 py-1 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-900 font-medium transition"
                                >
                                  <b>{ws.fullName}</b>{" "}
                                  <span className="opacity-75">
                                    → {ws.answer} ({ws.answerText})
                                  </span>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {q.unansweredStudents.length > 0 && (
                          <div className="space-y-1.5 shrink-0">
                            <div className="font-bold text-slate-500 flex items-center gap-1.5">
                              <HelpCircle className="w-4 h-4 shrink-0" />
                              <span>Не ответили:</span>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {q.unansweredStudents.map((us) => (
                                <span
                                  key={us.studentId}
                                  className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-600 font-medium"
                                >
                                  #{us.markerId} {us.fullName}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </article>
                );
              })
            )}
          </section>
        )}

        {/* ==================== ВКЛАДКА 2: ПЕРСОНАЛЬНЫЙ РАЗБОР ПО УЧЕНИКАМ ==================== */}
        {activeTab === "students" && (
          <section className="space-y-4">
            {/* Панель фильтров учеников */}
            <div className="no-print bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[240px]">
                <div className="relative flex-1 max-w-xs">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    value={searchStudent}
                    onChange={(e) => setSearchStudent(e.target.value)}
                    placeholder="Поиск ученика или #ID..."
                    className="w-full pl-9 pr-8 py-2 rounded-xl border border-slate-300 text-sm outline-none focus:border-indigo-500"
                  />
                  {searchStudent && (
                    <button
                      type="button"
                      onClick={() => setSearchStudent("")}
                      className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-700"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <select
                  value={scoreBand}
                  onChange={(e) => setScoreBand(e.target.value as ScoreBand)}
                  className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-medium"
                >
                  <option value="all">Все ученики ({report.studentMatrix.length})</option>
                  <option value="gaps">Только с пробелами &lt;70% ({summary.gapsCount})</option>
                  <option value="critical">Критично &lt;50% ({summary.distribution.critical})</option>
                  <option value="needsWork">Есть пробелы 50–69% ({summary.distribution.needsWork})</option>
                  <option value="good">Хорошо 70–84% ({summary.distribution.good})</option>
                  <option value="excellent">Отлично ≥85% ({summary.distribution.excellent})</option>
                  {absentCount > 0 && (
                    <option value="absent">Отсутствовали ({absentCount})</option>
                  )}
                </select>

                <select
                  value={studentSort}
                  onChange={(e) => setStudentSort(e.target.value as StudentSort)}
                  className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-medium"
                >
                  <option value="score_asc">Сначала с ошибками</option>
                  <option value="score_desc">Сначала лучшие</option>
                  <option value="marker_asc">По номеру карточки</option>
                  <option value="name_asc">По алфавиту</option>
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={onlyErrorsInStudentCard}
                    onChange={(e) => setOnlyErrorsInStudentCard(e.target.checked)}
                    className="rounded text-indigo-600"
                  />
                  <span>Внутри показывать только ошибки</span>
                </label>
                <button
                  type="button"
                  onClick={expandAllWithErrors}
                  className="px-3 py-1.5 rounded-xl bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-xs font-bold transition"
                >
                  Раскрыть с ошибками
                </button>
              </div>
            </div>

            {filteredStudents.length === 0 ? (
              <div className="bg-white rounded-3xl border border-slate-200 p-10 text-center text-sm text-slate-500">
                По заданным фильтрам учеников не найдено.
              </div>
            ) : (
              <div className="space-y-3">
                {filteredStudents.map((st) => {
                  const isOpen = Boolean(expandedStudents[st.studentId]);
                  const shownAnswers = onlyErrorsInStudentCard
                    ? st.answers.filter((a) => a.isCorrect !== true)
                    : st.answers;

                  return (
                    <div
                      key={st.studentId}
                      className={`rounded-2xl border shadow-sm overflow-hidden ${
                        st.isAbsent
                          ? "bg-slate-50/80 border-slate-200/80 border-dashed"
                          : "bg-white border-slate-200"
                      }`}
                    >
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => !st.isAbsent && toggleStudentExpand(st.studentId)}
                        onKeyDown={(e) => {
                          if (!st.isAbsent && (e.key === "Enter" || e.key === " ")) {
                            e.preventDefault();
                            toggleStudentExpand(st.studentId);
                          }
                        }}
                        className={`w-full p-4 flex flex-wrap items-center justify-between gap-3 transition text-left ${
                          st.isAbsent ? "cursor-default" : "hover:bg-slate-50/80 cursor-pointer"
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className={`w-9 h-9 rounded-xl font-mono text-xs font-extrabold flex items-center justify-center shrink-0 ${
                              st.isAbsent
                                ? "bg-slate-200/70 text-slate-500"
                                : "bg-indigo-50 text-indigo-700"
                            }`}
                          >
                            #{st.markerId}
                          </span>
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900 flex flex-wrap items-center gap-2">
                              <span className={st.isAbsent ? "text-slate-500 line-through" : ""}>
                                {st.fullName}
                              </span>
                              {st.isAbsent ? (
                                <span className="px-2 py-0.5 rounded-full border text-[11px] font-bold bg-slate-100 text-slate-600 border-slate-300">
                                  Отсутствовал
                                </span>
                              ) : (
                                <span
                                  className={`px-2 py-0.5 rounded-full border text-[11px] font-bold ${getScoreBadgeClass(
                                    st.scorePercent
                                  )}`}
                                >
                                  {st.scorePercent}% • {getBandLabel(st.scorePercent)}
                                </span>
                              )}
                            </div>
                            {st.isAbsent ? (
                              <div className="text-xs text-slate-500 mt-0.5">
                                Отсутствовал на уроке — не учитывается в среднем балле и пробелах
                              </div>
                            ) : (
                              <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-3">
                                <span className="text-emerald-700 font-medium">
                                  Верно: {st.correctCount}/{report.totalQuestions}
                                </span>
                                {st.wrongCount > 0 && (
                                  <span className="text-rose-600 font-semibold">
                                    Ошибок: {st.wrongCount} (
                                    {st.answers
                                      .filter((a) => a.isCorrect === false)
                                      .map((a) => `В${a.questionOrder}`)
                                      .join(", ")}
                                    )
                                  </span>
                                )}
                                {st.unansweredCount > 0 && (
                                  <span className="text-slate-400">
                                    Пропущено: {st.unansweredCount}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2.5">
                          {report.canEditAttendance && (
                            <button
                              type="button"
                              disabled={updatingAbsentId === st.studentId}
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleToggleAbsentInReport(st.studentId);
                              }}
                              title={
                                st.isAbsent
                                  ? "Вернуть ученика в присутствующие и пересчитать отчёт"
                                  : "Отметить, что ученик отсутствовал на уроке"
                              }
                              className={`no-print px-2.5 py-1 rounded-lg border text-xs font-semibold inline-flex items-center gap-1 transition disabled:opacity-50 ${
                                st.isAbsent
                                  ? "bg-white border-slate-300 text-slate-700 hover:bg-indigo-50 hover:border-indigo-300 hover:text-indigo-700"
                                  : "bg-slate-50 border-slate-200 text-slate-500 hover:bg-amber-50 hover:border-amber-300 hover:text-amber-800"
                              }`}
                            >
                              {st.isAbsent ? (
                                <>
                                  <RotateCcw className="w-3.5 h-3.5" />
                                  <span>Вернуть</span>
                                </>
                              ) : (
                                <>
                                  <UserX className="w-3.5 h-3.5" />
                                  <span>Отсутствовал</span>
                                </>
                              )}
                            </button>
                          )}

                          {!st.isAbsent && (
                            <>
                              {/* Мини-индикаторы по вопросам */}
                              <div className="hidden sm:flex items-center gap-1">
                                {st.answers.map((a) => (
                                  <span
                                    key={a.questionId}
                                    title={`В${a.questionOrder}: ${
                                      a.answer ? `${a.answer} (${a.answerText})` : "Нет ответа"
                                    }`}
                                    className={`w-6 h-6 rounded-lg text-[11px] font-bold flex items-center justify-center ${
                                      a.isCorrect === true
                                        ? "bg-emerald-100 text-emerald-800"
                                        : a.isCorrect === false
                                        ? "bg-rose-100 text-rose-800"
                                        : "bg-slate-100 text-slate-400"
                                    }`}
                                  >
                                    {a.answer ?? "—"}
                                  </span>
                                ))}
                              </div>
                              {isOpen ? (
                                <ChevronUp className="w-5 h-5 text-slate-400" />
                              ) : (
                                <ChevronDown className="w-5 h-5 text-slate-400" />
                              )}
                            </>
                          )}
                        </div>
                      </div>

                      {!st.isAbsent && isOpen && (
                        <div className="px-4 pb-4 pt-2 border-t border-slate-100 bg-slate-50/50 space-y-2.5">
                          {shownAnswers.length === 0 ? (
                            <div className="text-xs font-semibold text-emerald-700 py-2">
                              ✓ Ученик ответил на все вопросы без единой ошибки!
                            </div>
                          ) : (
                            shownAnswers.map((a) => (
                              <div
                                key={a.questionId}
                                className={`p-3.5 rounded-2xl border flex flex-col md:flex-row md:items-center justify-between gap-3 ${
                                  a.isCorrect === true
                                    ? "bg-white border-emerald-200"
                                    : a.isCorrect === false
                                    ? "bg-rose-50/70 border-rose-200"
                                    : "bg-white border-slate-200"
                                }`}
                              >
                                <div className="space-y-1 min-w-0 flex-1">
                                  <div className="flex items-center gap-2 text-xs font-bold">
                                    <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white">
                                      Вопрос #{a.questionOrder}
                                    </span>
                                    {a.isCorrect === true ? (
                                      <span className="text-emerald-700 inline-flex items-center gap-1">
                                        <CheckCircle2 className="w-3.5 h-3.5" /> Верно
                                      </span>
                                    ) : a.isCorrect === false ? (
                                      <span className="text-rose-700 inline-flex items-center gap-1">
                                        <XCircle className="w-3.5 h-3.5" /> Ошибка
                                      </span>
                                    ) : (
                                      <span className="text-slate-500">Нет ответа</span>
                                    )}
                                  </div>
                                  <p className="text-sm font-medium text-slate-900">
                                    {a.questionText}
                                  </p>
                                </div>

                                <div className="flex flex-col sm:flex-row gap-2 text-xs shrink-0">
                                  <div
                                    className={`px-3 py-2 rounded-xl border ${
                                      a.isCorrect === true
                                        ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                                        : a.isCorrect === false
                                        ? "bg-white border-rose-300 text-rose-900"
                                        : "bg-slate-100 border-slate-200 text-slate-500"
                                    }`}
                                  >
                                    <div className="text-[10px] uppercase font-bold opacity-70">
                                      Ответ ученика
                                    </div>
                                    <div className="font-bold mt-0.5">
                                      {a.answer ? `${a.answer}) ${a.answerText}` : "Не отвечал"}
                                    </div>
                                  </div>

                                  {a.isCorrect !== true && (
                                    <div className="px-3 py-2 rounded-xl border bg-emerald-50 border-emerald-200 text-emerald-900">
                                      <div className="text-[10px] uppercase font-bold opacity-70">
                                        Правильный ответ
                                      </div>
                                      <div className="font-bold mt-0.5">
                                        {a.correctOption}) {a.correctText}
                                      </div>
                                    </div>
                                  )}
                                </div>
                              </div>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* ==================== ВКЛАДКА 3: ИНТЕРАКТИВНАЯ МАТРИЦА ==================== */}
        {activeTab === "matrix" && (
          <section className="space-y-4">
            <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-bold text-slate-900">Интерактивная матрица результатов</h2>
                  <p className="text-xs text-slate-500">
                    Нажмите на любую букву в таблице, чтобы увидеть текст вопроса, выбранный и правильный ответ
                  </p>
                </div>
                <label className="no-print flex items-center gap-2 text-sm cursor-pointer font-medium">
                  <input
                    type="checkbox"
                    checked={scoreBand === "gaps"}
                    onChange={(e) => setScoreBand(e.target.checked ? "gaps" : "all")}
                    className="rounded text-indigo-600"
                  />
                  <span>Показать только с пробелами (&lt; 70%)</span>
                </label>
              </div>

              {/* Панель детального просмотра выбранной ячейки */}
              {inspectedCell && (
                <div className="p-4 bg-indigo-50/70 border-b border-indigo-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="text-xs font-bold text-indigo-800">
                      #{inspectedCell.student.markerId} {inspectedCell.student.fullName} • Вопрос #
                      {inspectedCell.answer.questionOrder}
                    </div>
                    <div className="text-sm font-semibold text-slate-900">
                      {inspectedCell.answer.questionText}
                    </div>
                    <div className="flex flex-wrap gap-3 text-xs pt-0.5">
                      <span
                        className={`font-bold ${
                          inspectedCell.answer.isCorrect
                            ? "text-emerald-700"
                            : inspectedCell.answer.answer
                            ? "text-rose-700"
                            : "text-slate-500"
                        }`}
                      >
                        Выбрал:{" "}
                        {inspectedCell.answer.answer
                          ? `${inspectedCell.answer.answer}) ${inspectedCell.answer.answerText}`
                          : "Нет ответа"}
                      </span>
                      <span className="font-bold text-emerald-700">
                        Верный ответ: {inspectedCell.answer.correctOption}){" "}
                        {inspectedCell.answer.correctText}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setInspectedCell(null)}
                    className="self-start md:self-center p-1.5 rounded-lg hover:bg-indigo-100 text-indigo-700"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Карточка</th>
                      <th className="px-4 py-3 font-semibold">Ученик</th>
                      {report.questionStats.map((q) => (
                        <th key={q.questionId} className="px-3 py-3 font-semibold text-center">
                          <button
                            type="button"
                            onClick={() => jumpToQuestion(q.questionId)}
                            title={q.text}
                            className="hover:text-indigo-600 transition"
                          >
                            <div>В{q.order}</div>
                            <div className="text-[10px] font-mono font-normal text-slate-400">
                              ({q.correctOption}) {q.accuracyPercent}%
                            </div>
                          </button>
                        </th>
                      ))}
                      <th className="px-4 py-3 font-semibold text-right">Итог</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredStudents.map((st) => (
                      <tr
                        key={st.studentId}
                        className={st.isAbsent ? "bg-slate-50/70 text-slate-400" : "hover:bg-slate-50"}
                      >
                        <td className="px-4 py-3 font-mono text-slate-500">#{st.markerId}</td>
                        <td className="px-4 py-3 font-semibold text-slate-900">
                          <button
                            type="button"
                            onClick={() => {
                              setActiveTab("students");
                              setSearchStudent(st.fullName);
                              if (!st.isAbsent) setExpandedStudents({ [st.studentId]: true });
                            }}
                            className={`hover:text-indigo-600 text-left ${
                              st.isAbsent ? "text-slate-500 line-through" : ""
                            }`}
                          >
                            {st.fullName}
                          </button>
                        </td>
                        {st.answers.map((a) => {
                          if (st.isAbsent) {
                            return (
                              <td key={a.questionId} className="px-3 py-2.5 text-center">
                                <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-[10px] font-semibold bg-slate-100 text-slate-400">
                                  н/б
                                </span>
                              </td>
                            );
                          }
                          const isInspected =
                            inspectedCell?.student.studentId === st.studentId &&
                            inspectedCell?.answer.questionId === a.questionId;
                          return (
                            <td key={a.questionId} className="px-3 py-2.5 text-center">
                              <button
                                type="button"
                                onClick={() => setInspectedCell({ student: st, answer: a })}
                                title={
                                  a.answer
                                    ? `В${a.questionOrder}: выбрал ${a.answer}) ${a.answerText}\nВерно: ${a.correctOption}) ${a.correctText}`
                                    : `В${a.questionOrder}: нет ответа (верно: ${a.correctOption}) ${a.correctText})`
                                }
                                className={`inline-flex items-center justify-center w-8 h-8 rounded-lg text-xs font-bold transition ${
                                  isInspected ? "ring-2 ring-indigo-600 scale-110" : "hover:scale-105"
                                } ${
                                  a.isCorrect === true
                                    ? "bg-emerald-100 text-emerald-800"
                                    : a.isCorrect === false
                                    ? "bg-rose-100 text-rose-800"
                                    : "bg-slate-100 text-slate-400"
                                }`}
                              >
                                {a.answer ?? "—"}
                              </button>
                            </td>
                          );
                        })}
                        <td className="px-4 py-3 text-right">
                          {st.isAbsent ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-xs font-bold bg-slate-100 text-slate-600 border-slate-300">
                              Отсутствовал
                            </span>
                          ) : (
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-xs font-bold ${getScoreBadgeClass(
                                st.scorePercent
                              )}`}
                            >
                              {st.scorePercent}% ({st.correctCount}/{report.totalQuestions})
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

export default function ReportPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 text-slate-500 flex items-center justify-center">
          Формирование отчёта...
        </div>
      }
    >
      <ReportContent />
    </Suspense>
  );
}
