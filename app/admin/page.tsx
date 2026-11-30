"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Archive,
  ArrowLeft,
  BarChart3,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileSearch,
  FileText,
  Globe,
  Lock,
  LogOut,
  Monitor,
  Plus,
  Radio,
  RefreshCw,
  Save,
  Search,
  Shield,
  Trash2,
  UserPlus,
  Users,
  X,
  XCircle,
} from "lucide-react";
import {
  ArchiveDetailModal,
  type ArchiveDetailRecord,
} from "./_components/ArchiveDetailModal";
import {
  QuizPreviewModal,
  type QuizDetailRecord,
} from "./_components/QuizPreviewModal";

interface PublicTeacher {
  id: string;
  fullName: string;
  subject: string;
  role: "TEACHER" | "ADMIN";
}

interface AdminTeacher extends PublicTeacher {
  pinCode: string;
  createdAt: string;
  _count: {
    quizzes: number;
    sessions: number;
  };
  archivedSessionsCount: number;
}

interface AdminSessionItem {
  id: string;
  code: string;
  status: "ACTIVE" | "FINISHED";
  createdAt: string;
  expiresAt: string;
  remainingMs: number;
  className: string;
  totalStudents: number;
  quizTitle: string;
  quizSubject: string | null;
  totalQuestions: number;
  teacherId: string | null;
  teacherName: string | null;
  teacherSubject: string | null;
  responsesCount: number;
  isArchived: boolean;
  closedAt: string | null;
  closeReason: string | null;
}

interface ArchiveSummaryItem {
  id: string;
  sessionCode: string;
  className: string;
  quizTitle: string;
  quizSubject: string | null;
  teacherId: string | null;
  teacherName: string | null;
  teacherSubject: string | null;
  status: string;
  closeReason: string;
  startedAt: string;
  closedAt: string;
  totalStudents: number;
  participatedStudents: number;
  totalQuestions: number;
  totalResponses: number;
  totalCorrect: number;
  totalWrong: number;
  avgScorePercent: number;
  gapsCount: number;
  hardestQuestion: {
    questionId: string;
    order: number;
    text: string;
    accuracyPercent: number;
    wrongCount: number;
  } | null;
  distribution: {
    excellent: number;
    good: number;
    needsWork: number;
    critical: number;
  };
}

interface AdminAnalytics {
  totalArchived: number;
  activeSessionsCount: number;
  teachersCount: number;
  avgScorePercent: number;
  totalResponses: number;
  totalCorrect: number;
  totalWrong: number;
  byTeacher: Array<{
    teacherName: string;
    teacherSubject: string | null;
    sessionsCount: number;
    totalResponses: number;
    totalCorrect: number;
    totalWrong: number;
    avgScorePercent: number;
    lastSessionAt: string;
  }>;
  byClass: Array<{
    className: string;
    sessionsCount: number;
    totalResponses: number;
    totalCorrect: number;
    totalWrong: number;
    avgScorePercent: number;
    gapsTotal: number;
    lastSessionAt: string;
  }>;
}

interface AdminQuizItem {
  id: string;
  title: string;
  subject: string | null;
  isShared: boolean;
  teacherId: string | null;
  teacherName: string | null;
  teacherSubject: string | null;
  questionsCount: number;
  sessionsCount: number;
  createdAt: string;
}

type AdminTab = "overview" | "sessions" | "results" | "quizzes" | "teachers";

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

function formatRemaining(ms: number): string {
  if (ms <= 0) return "истекла";
  const totalMinutes = Math.floor(ms / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0) return `${hours}ч ${minutes}м`;
  return `${minutes}м`;
}

function getScoreBadge(percent: number): string {
  if (percent >= 85) return "bg-emerald-100 text-emerald-800 border-emerald-200";
  if (percent >= 70) return "bg-sky-100 text-sky-800 border-sky-200";
  if (percent >= 50) return "bg-amber-100 text-amber-800 border-amber-200";
  return "bg-rose-100 text-rose-800 border-rose-200";
}

function getCloseReasonBadge(reason?: string | null): { label: string; cls: string } {
  switch (reason) {
    case "AUTO_24H":
      return {
        label: "Авто 24ч",
        cls: "bg-amber-50 text-amber-800 border-amber-200",
      };
    case "MANUAL":
      return {
        label: "Вручную",
        cls: "bg-slate-100 text-slate-700 border-slate-200",
      };
    case "ARCHIVED_ON_DELETE":
      return {
        label: "Из удалённой",
        cls: "bg-indigo-50 text-indigo-700 border-indigo-200",
      };
    default:
      return {
        label: "Архив",
        cls: "bg-slate-100 text-slate-600 border-slate-200",
      };
  }
}

export default function AdminPage() {
  const [authChecked, setAuthChecked] = useState(false);
  const [currentAdmin, setCurrentAdmin] = useState<PublicTeacher | null>(null);
  const [publicAdmins, setPublicAdmins] = useState<PublicTeacher[]>([]);
  const [loginTeacherId, setLoginTeacherId] = useState("");
  const [loginPin, setLoginPin] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);

  const [tab, setTab] = useState<AdminTab>("overview");
  const [loading, setLoading] = useState(false);
  const [banner, setBanner] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Data
  const [teachers, setTeachers] = useState<AdminTeacher[]>([]);
  const [sessions, setSessions] = useState<AdminSessionItem[]>([]);
  const [quizzes, setQuizzes] = useState<AdminQuizItem[]>([]);
  const [results, setResults] = useState<ArchiveSummaryItem[]>([]);
  const [analytics, setAnalytics] = useState<AdminAnalytics | null>(null);
  const [filterOptions, setFilterOptions] = useState<{
    teachers: string[];
    classes: string[];
    subjects: string[];
  }>({ teachers: [], classes: [], subjects: [] });

  // Filters
  const [sessionFilter, setSessionFilter] = useState<"ACTIVE" | "ALL" | "FINISHED">("ACTIVE");
  const [resSearch, setResSearch] = useState("");
  const [resTeacher, setResTeacher] = useState("");
  const [resClass, setResClass] = useState("");
  const [resSubject, setResSubject] = useState("");
  const [resFrom, setResFrom] = useState("");
  const [resTo, setResTo] = useState("");

  // Quizzes filters & preview
  const [quizSearch, setQuizSearch] = useState("");
  const [quizAuthor, setQuizAuthor] = useState("");
  const [quizSubject, setQuizSubject] = useState("");
  const [quizVisibility, setQuizVisibility] = useState<"all" | "shared" | "private">("all");
  const [quizLoadingId, setQuizLoadingId] = useState<string | null>(null);
  const [selectedQuiz, setSelectedQuiz] = useState<QuizDetailRecord | null>(null);

  // Archive detail modal
  const [detailLoadingId, setDetailLoadingId] = useState<string | null>(null);
  const [selectedArchive, setSelectedArchive] = useState<ArchiveDetailRecord | null>(null);

  // Teacher management state
  const [newName, setNewName] = useState("");
  const [newSubject, setNewSubject] = useState("");
  const [newPin, setNewPin] = useState("");
  const [newRole, setNewRole] = useState<"TEACHER" | "ADMIN">("TEACHER");
  const [teacherSearch, setTeacherSearch] = useState("");
  const [visiblePins, setVisiblePins] = useState<Record<string, boolean>>({});
  const [editingTeacherId, setEditingTeacherId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<{
    fullName: string;
    subject: string;
    pinCode: string;
    role: "TEACHER" | "ADMIN";
  }>({ fullName: "", subject: "", pinCode: "", role: "TEACHER" });

  const loadDashboard = useCallback(
    async (opts?: {
      search?: string;
      teacher?: string;
      className?: string;
      subject?: string;
      from?: string;
      to?: string;
    }) => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        const s = opts?.search ?? resSearch;
        const t = opts?.teacher ?? resTeacher;
        const c = opts?.className ?? resClass;
        const subj = opts?.subject ?? resSubject;
        const f = opts?.from ?? resFrom;
        const to = opts?.to ?? resTo;
        if (s.trim()) params.set("search", s.trim());
        if (t) params.set("teacher", t);
        if (c) params.set("className", c);
        if (subj) params.set("subject", subj);
        if (f) params.set("from", f);
        if (to) params.set("to", to);

        const [tRes, sRes, rRes, qRes] = await Promise.all([
          fetch("/api/admin/teachers", { cache: "no-store" }),
          fetch("/api/admin/sessions", { cache: "no-store" }),
          fetch(`/api/admin/results?${params.toString()}`, { cache: "no-store" }),
          fetch("/api/admin/quizzes", { cache: "no-store" }),
        ]);

        if (tRes.status === 401 || tRes.status === 403) {
          setCurrentAdmin(null);
          return;
        }

        if (tRes.ok) {
          setTeachers(await tRes.json());
        }
        if (sRes.ok) {
          const sJson = await sRes.json();
          setSessions(sJson.sessions ?? []);
        }
        if (rRes.ok) {
          const rJson = await rRes.json();
          setResults(rJson.results ?? []);
          setAnalytics(rJson.analytics ?? null);
          setFilterOptions(rJson.filterOptions ?? { teachers: [], classes: [], subjects: [] });
        }
        if (qRes.ok) {
          setQuizzes(await qRes.json());
        }
      } catch {
        setBanner({ type: "err", text: "Ошибка загрузки данных админ-панели" });
      } finally {
        setLoading(false);
      }
    },
    [resClass, resFrom, resSearch, resSubject, resTeacher, resTo]
  );

  // Initial auth check
  useEffect(() => {
    let cancelled = false;
    async function init() {
      try {
        const [meRes, tRes] = await Promise.all([
          fetch("/api/admin/me", { cache: "no-store" }),
          fetch("/api/teachers", { cache: "no-store" }),
        ]);

        if (cancelled) return;

        if (tRes.ok) {
          const list: PublicTeacher[] = await tRes.json();
          const admins = list.filter((t) => t.role === "ADMIN");
          const selectable = admins.length > 0 ? admins : list;
          setPublicAdmins(selectable);
          if (selectable.length > 0) {
            setLoginTeacherId(selectable[0].id);
          }
        }

        if (meRes.ok) {
          const me = await meRes.json();
          if (me.authenticated && me.teacher) {
            setCurrentAdmin(me.teacher);
          }
        }
      } finally {
        if (!cancelled) setAuthChecked(true);
      }
    }
    init();
    return () => {
      cancelled = true;
    };
  }, []);

  // Load dashboard whenever admin is authenticated or archive filters change
  useEffect(() => {
    if (!currentAdmin) return;
    let cancelled = false;
    async function run() {
      if (!cancelled) await loadDashboard();
    }
    run();
    return () => {
      cancelled = true;
    };
  }, [currentAdmin, loadDashboard]);

  async function handleAdminLogin(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);
    const res = await fetch("/api/teachers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "login",
        teacherId: loginTeacherId,
        pinCode: loginPin,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setAuthError(data.error || "Ошибка входа");
      return;
    }
    if (data.role !== "ADMIN") {
      setAuthError("У выбранного профиля нет прав администратора");
      return;
    }
    setCurrentAdmin(data);
    setLoginPin("");
    try {
      localStorage.setItem("school_plickers_teacher", JSON.stringify(data));
    } catch {}
  }

  async function handleLogout() {
    await fetch("/api/teachers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "logout" }),
    });
    try {
      localStorage.removeItem("school_plickers_teacher");
    } catch {}
    setCurrentAdmin(null);
  }

  // --- Teachers CRUD ---
  function generateRandomPin() {
    const pin = String(Math.floor(1000 + Math.random() * 9000));
    setNewPin(pin);
  }

  async function handleAddTeacher(e: React.FormEvent) {
    e.preventDefault();
    setBanner(null);
    const res = await fetch("/api/admin/teachers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fullName: newName,
        subject: newSubject,
        pinCode: newPin,
        role: newRole,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setBanner({ type: "err", text: data.error || "Не удалось добавить учителя" });
      return;
    }
    setNewName("");
    setNewSubject("");
    setNewPin("");
    setNewRole("TEACHER");
    setBanner({ type: "ok", text: `Учитель «${data.fullName}» добавлен (PIN: ${data.pinCode})` });
    await loadDashboard();
  }

  function startEditTeacher(t: AdminTeacher) {
    setEditingTeacherId(t.id);
    setEditForm({
      fullName: t.fullName,
      subject: t.subject,
      pinCode: t.pinCode,
      role: t.role,
    });
  }

  async function handleSaveTeacherEdit(id: string) {
    setBanner(null);
    const res = await fetch(`/api/admin/teachers/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(editForm),
    });
    const data = await res.json();
    if (!res.ok) {
      setBanner({ type: "err", text: data.error || "Ошибка сохранения изменений" });
      return;
    }
    setEditingTeacherId(null);
    setBanner({ type: "ok", text: `Данные учителя «${data.fullName}» обновлены` });
    await loadDashboard();
  }

  async function handleDeleteTeacher(t: AdminTeacher) {
    const confirmed = window.confirm(
      `Удалить учителя «${t.fullName}» (${t.subject})?\n\nВсе проведённые этим учителем тесты и их результаты сохранятся в архиве с указанием его ФИО.`
    );
    if (!confirmed) return;

    setBanner(null);
    const res = await fetch(`/api/admin/teachers/${t.id}`, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) {
      setBanner({ type: "err", text: data.error || "Ошибка удаления учителя" });
      return;
    }
    setBanner({
      type: "ok",
      text: `Учитель «${t.fullName}» удалён. Его проведённые тесты сохранены в архиве.`,
    });
    await loadDashboard();
  }

  // --- Sessions management ---
  async function handleCloseSession(code: string) {
    setBanner(null);
    const res = await fetch("/api/admin/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "close_one", code }),
    });
    const data = await res.json();
    if (!res.ok) {
      setBanner({ type: "err", text: data.error || "Не удалось закрыть сессию" });
      return;
    }
    setBanner({
      type: "ok",
      text: `Сессия ${code} закрыта, результаты сохранены в архив.`,
    });
    await loadDashboard();
  }

  async function handleCloseAllActive() {
    const count = sessions.filter((s) => s.status === "ACTIVE").length;
    if (count === 0) return;
    if (
      !window.confirm(
        `Закрыть все открытые сессии (${count} шт.)?\nРезультаты каждой сессии будут сохранены в архив.`
      )
    ) {
      return;
    }
    setBanner(null);
    const res = await fetch("/api/admin/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "close_all_active" }),
    });
    const data = await res.json();
    if (!res.ok) {
      setBanner({ type: "err", text: data.error || "Ошибка массового закрытия" });
      return;
    }
    setBanner({
      type: "ok",
      text: `Закрыто сессий: ${data.closed}. Все результаты сохранены в архив.`,
    });
    await loadDashboard();
  }

  async function handleDeleteLiveSession(s: AdminSessionItem) {
    const msg =
      s.responsesCount > 0
        ? `Удалить сессию ${s.code} из списка недавних?\nРезультаты (${s.responsesCount} ответов) предварительно сохранятся в архиве.`
        : `Удалить сессию ${s.code} (ответов нет) из списка недавних?`;
    if (!window.confirm(msg)) return;

    setBanner(null);
    const res = await fetch(`/api/sessions/${s.code}`, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) {
      setBanner({ type: "err", text: data.error || "Не удалось удалить сессию" });
      return;
    }
    setBanner({ type: "ok", text: `Сессия ${s.code} удалена из списка недавних.` });
    await loadDashboard();
  }

  // --- Archive details & export ---
  async function handleOpenArchiveDetail(id: string) {
    setDetailLoadingId(id);
    setBanner(null);
    try {
      const res = await fetch(`/api/admin/results/${id}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) {
        setBanner({ type: "err", text: data.error || "Ошибка загрузки разбора" });
        return;
      }
      setSelectedArchive(data);
    } finally {
      setDetailLoadingId(null);
    }
  }

  async function handleDeleteArchive(item: ArchiveSummaryItem) {
    if (
      !window.confirm(
        `Окончательно удалить из архива результаты теста «${item.quizTitle}» (${item.className}, код ${item.sessionCode})?\nЭто действие необратимо.`
      )
    ) {
      return;
    }
    setBanner(null);
    const res = await fetch(`/api/admin/results/${item.id}`, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) {
      setBanner({ type: "err", text: data.error || "Ошибка удаления записи" });
      return;
    }
    setBanner({ type: "ok", text: `Запись ${item.sessionCode} удалена из архива.` });
    await loadDashboard();
  }

  function handleExportArchiveCsv() {
    if (results.length === 0) return;
    const esc = (v: string | number | null | undefined) => {
      const s = String(v ?? "");
      if (/[";,\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
      return s;
    };
    const headers = [
      "Код сессии",
      "Дата запуска",
      "Дата закрытия",
      "Причина закрытия",
      "Учитель",
      "Предмет учителя",
      "Класс",
      "Тест",
      "Предмет теста",
      "Вопросов",
      "Участие",
      "Всего ответов",
      "Верно",
      "Ошибок",
      "Средний балл (%)",
      "Учеников с пробелами (<70%)",
      "Самый сложный вопрос",
    ];
    const rows = results.map((r) =>
      [
        r.sessionCode,
        formatDateRu(r.startedAt),
        formatDateRu(r.closedAt),
        getCloseReasonBadge(r.closeReason).label,
        r.teacherName ?? "Не указан",
        r.teacherSubject ?? "",
        r.className,
        r.quizTitle,
        r.quizSubject ?? "",
        r.totalQuestions,
        `${r.participatedStudents}/${r.totalStudents}`,
        r.totalResponses,
        r.totalCorrect,
        r.totalWrong,
        `${r.avgScorePercent}%`,
        r.gapsCount,
        r.hardestQuestion
          ? `В${r.hardestQuestion.order} (${r.hardestQuestion.accuracyPercent}%): ${r.hardestQuestion.text}`
          : "",
      ]
        .map(esc)
        .join(";")
    );
    const csv = "\uFEFF" + [headers.map(esc).join(";"), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ngs_quick_review_archive_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  // --- Quizzes management ---
  async function handleOpenQuizPreview(id: string) {
    setQuizLoadingId(id);
    setBanner(null);
    try {
      const res = await fetch(`/api/admin/quizzes/${id}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) {
        setBanner({ type: "err", text: data.error || "Ошибка загрузки теста" });
        return;
      }
      setSelectedQuiz(data);
    } finally {
      setQuizLoadingId(null);
    }
  }

  async function handleToggleQuizShared(q: AdminQuizItem) {
    setBanner(null);
    const res = await fetch(`/api/admin/quizzes/${q.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isShared: !q.isShared }),
    });
    const data = await res.json();
    if (!res.ok) {
      setBanner({ type: "err", text: data.error || "Не удалось обновить доступ теста" });
      return;
    }
    setBanner({
      type: "ok",
      text: `Тест «${q.title}» теперь ${data.isShared ? "общий для всех учителей" : "личный"}.`,
    });
    await loadDashboard();
  }

  async function handleDeleteQuizAdmin(q: AdminQuizItem) {
    const confirmed = window.confirm(
      `Удалить тест «${q.title}» (${q.questionsCount} вопр.)?\n\nВсе уже проведённые опросы с ответами предварительно сохранятся в архиве результатов.`
    );
    if (!confirmed) return;

    setBanner(null);
    const res = await fetch(`/api/admin/quizzes/${q.id}`, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) {
      setBanner({ type: "err", text: data.error || "Ошибка удаления теста" });
      return;
    }
    setBanner({
      type: "ok",
      text: `Тест «${q.title}» удалён. Проведённые результаты сохранены в архиве.`,
    });
    await loadDashboard();
  }

  // Computed lists
  const activeSessions = useMemo(
    () => sessions.filter((s) => s.status === "ACTIVE"),
    [sessions]
  );

  const visibleSessions = useMemo(() => {
    if (sessionFilter === "ACTIVE") return activeSessions;
    if (sessionFilter === "FINISHED") return sessions.filter((s) => s.status === "FINISHED");
    return sessions;
  }, [activeSessions, sessionFilter, sessions]);

  const filteredTeachers = useMemo(() => {
    const q = teacherSearch.trim().toLowerCase();
    if (!q) return teachers;
    return teachers.filter(
      (t) =>
        t.fullName.toLowerCase().includes(q) ||
        t.subject.toLowerCase().includes(q)
    );
  }, [teacherSearch, teachers]);

  const filteredResultsStats = useMemo(() => {
    const count = results.length;
    const avg =
      count > 0
        ? Math.round(results.reduce((acc, r) => acc + r.avgScorePercent, 0) / count)
        : 0;
    const responses = results.reduce((acc, r) => acc + r.totalResponses, 0);
    const correct = results.reduce((acc, r) => acc + r.totalCorrect, 0);
    const wrong = results.reduce((acc, r) => acc + r.totalWrong, 0);
    return { count, avg, responses, correct, wrong };
  }, [results]);

  const quizFilterOptions = useMemo(() => {
    const authors = new Set<string>();
    const subjects = new Set<string>();
    for (const q of quizzes) {
      if (q.teacherName) authors.add(q.teacherName);
      if (q.subject) subjects.add(q.subject);
    }
    return {
      authors: Array.from(authors).sort((a, b) => a.localeCompare(b, "ru")),
      subjects: Array.from(subjects).sort((a, b) => a.localeCompare(b, "ru")),
    };
  }, [quizzes]);

  const filteredQuizzes = useMemo(() => {
    const s = quizSearch.trim().toLowerCase();
    return quizzes.filter((q) => {
      if (quizVisibility === "shared" && !q.isShared) return false;
      if (quizVisibility === "private" && q.isShared) return false;
      if (quizAuthor) {
        if (quizAuthor === "__NONE__") {
          if (q.teacherName) return false;
        } else if (q.teacherName !== quizAuthor) {
          return false;
        }
      }
      if (quizSubject && q.subject !== quizSubject) return false;
      if (s) {
        const hay = [q.title, q.subject ?? "", q.teacherName ?? "", q.teacherSubject ?? ""]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(s)) return false;
      }
      return true;
    });
  }, [quizAuthor, quizSearch, quizSubject, quizVisibility, quizzes]);

  // Loading auth state
  if (!authChecked) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-sm text-slate-500">
        Проверка доступа...
      </div>
    );
  }

  // Login gate
  if (!currentAdmin) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white rounded-3xl border border-slate-200 shadow-sm p-6 sm:p-8 space-y-6">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-indigo-600 text-white flex items-center justify-center">
              <Shield className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold text-slate-900">
                Админ-панель
              </h1>
              <p className="text-xs text-slate-500">
                NGS Quick Review • Вход по PIN администратора
              </p>
            </div>
          </div>

          {publicAdmins.length === 0 ? (
            <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 text-sm text-amber-900 space-y-2">
              <div className="font-semibold">Нет профилей администратора</div>
              <p className="text-xs">
                Создайте первый профиль на главной странице — ему автоматически будет назначена роль администратора.
              </p>
            </div>
          ) : (
            <form onSubmit={handleAdminLogin} className="space-y-4">
              <label className="block text-sm">
                <span className="block text-slate-600 font-medium mb-1">
                  Профиль администратора
                </span>
                <select
                  value={loginTeacherId}
                  onChange={(e) => setLoginTeacherId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 bg-white text-sm"
                >
                  {publicAdmins.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.fullName} ({t.role === "ADMIN" ? "Админ" : t.subject})
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-sm">
                <span className="block text-slate-600 font-medium mb-1">
                  PIN-код
                </span>
                <input
                  required
                  type="password"
                  value={loginPin}
                  onChange={(e) => setLoginPin(e.target.value)}
                  placeholder="Введите PIN"
                  autoFocus
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
                />
              </label>

              {authError && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-700 font-medium">
                  {authError}
                </div>
              )}

              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 transition"
              >
                <Lock className="w-4 h-4" /> Войти в админ-панель
              </button>
            </form>
          )}

          <div className="pt-2 border-t border-slate-100 text-center">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-indigo-600"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Вернуться на главную
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Header */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-extrabold text-slate-900 leading-tight">
                NGS Quick Review • Админ-панель
              </h1>
              <p className="text-xs text-slate-500">
                Учителя, сессии (автозакрытие 24ч) и постоянный архив результатов
              </p>
            </div>
          </div>

          <nav className="flex flex-wrap bg-slate-100 p-1 rounded-xl text-xs sm:text-sm gap-0.5">
            <button
              type="button"
              onClick={() => setTab("overview")}
              className={`px-3 py-1.5 rounded-lg font-medium inline-flex items-center gap-1.5 transition ${
                tab === "overview"
                  ? "bg-white shadow-xs text-slate-900"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <BarChart3 className="w-4 h-4" /> Обзор
            </button>
            <button
              type="button"
              onClick={() => setTab("sessions")}
              className={`px-3 py-1.5 rounded-lg font-medium inline-flex items-center gap-1.5 transition ${
                tab === "sessions"
                  ? "bg-white shadow-xs text-slate-900"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Radio className="w-4 h-4" />
              Сессии
              {activeSessions.length > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold">
                  {activeSessions.length}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setTab("results")}
              className={`px-3 py-1.5 rounded-lg font-medium inline-flex items-center gap-1.5 transition ${
                tab === "results"
                  ? "bg-white shadow-xs text-slate-900"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Archive className="w-4 h-4" />
              Архив результатов
              {analytics && (
                <span className="px-1.5 py-0.2 rounded-full bg-indigo-100 text-indigo-800 text-[11px] font-bold">
                  {analytics.totalArchived}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setTab("quizzes")}
              className={`px-3 py-1.5 rounded-lg font-medium inline-flex items-center gap-1.5 transition ${
                tab === "quizzes"
                  ? "bg-white shadow-xs text-slate-900"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <FileText className="w-4 h-4" />
              Тесты ({quizzes.length})
            </button>
            <button
              type="button"
              onClick={() => setTab("teachers")}
              className={`px-3 py-1.5 rounded-lg font-medium inline-flex items-center gap-1.5 transition ${
                tab === "teachers"
                  ? "bg-white shadow-xs text-slate-900"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Users className="w-4 h-4" />
              Учителя ({teachers.length})
            </button>
          </nav>

          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => loadDashboard()}
              disabled={loading}
              title="Обновить данные"
              className="p-2 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 transition"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            </button>
            <Link
              href="/"
              className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 font-medium text-slate-700 inline-flex items-center gap-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Главная
            </Link>
            <span className="hidden md:inline-flex px-2.5 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 font-semibold">
              {currentAdmin.fullName}
            </span>
            <button
              type="button"
              onClick={handleLogout}
              title="Выйти"
              className="p-2 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-6 space-y-6">
        {banner && (
          <div
            className={`px-4 py-3 rounded-2xl border text-sm flex items-center justify-between gap-3 ${
              banner.type === "ok"
                ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                : "bg-rose-50 border-rose-200 text-rose-900"
            }`}
          >
            <span>{banner.text}</span>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="p-1 rounded-lg hover:bg-black/5"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* TAB 1: OVERVIEW */}
        {tab === "overview" && (
          <div className="space-y-6">
            {/* KPI cards */}
            <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <button
                type="button"
                onClick={() => setTab("results")}
                className="text-left bg-white rounded-2xl border border-slate-200 hover:border-indigo-300 p-5 shadow-xs transition"
              >
                <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
                  <span>Тестов в архиве</span>
                  <Archive className="w-4 h-4 text-indigo-500" />
                </div>
                <div className="text-3xl font-extrabold text-slate-900 mt-2">
                  {analytics?.totalArchived ?? 0}
                </div>
                <div className="text-xs text-slate-500 mt-1">
                  Все закрытые опросы сохранены навсегда
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setSessionFilter("ACTIVE");
                  setTab("sessions");
                }}
                className="text-left bg-white rounded-2xl border border-slate-200 hover:border-emerald-300 p-5 shadow-xs transition"
              >
                <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
                  <span>Открытых сессий</span>
                  <Radio className="w-4 h-4 text-emerald-500" />
                </div>
                <div className="text-3xl font-extrabold text-emerald-600 mt-2">
                  {activeSessions.length}
                </div>
                <div className="text-xs text-slate-500 mt-1">
                  Автозакрытие через 24 часа после старта
                </div>
              </button>

              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
                <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
                  <span>Средний балл по школе</span>
                  <BarChart3 className="w-4 h-4 text-indigo-500" />
                </div>
                <div className="text-3xl font-extrabold text-slate-900 mt-2">
                  {analytics?.avgScorePercent ?? 0}%
                </div>
                <div className="text-xs text-slate-500 mt-1 flex items-center gap-2.5">
                  <span className="text-emerald-700 font-medium">
                    {analytics?.totalCorrect ?? 0} верно
                  </span>
                  <span className="text-rose-700 font-medium">
                    {analytics?.totalWrong ?? 0} ошибок
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setTab("teachers")}
                className="text-left bg-white rounded-2xl border border-slate-200 hover:border-indigo-300 p-5 shadow-xs transition"
              >
                <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
                  <span>Учителей в системе</span>
                  <Users className="w-4 h-4 text-indigo-500" />
                </div>
                <div className="text-3xl font-extrabold text-slate-900 mt-2">
                  {teachers.length}
                </div>
                <div className="text-xs text-slate-500 mt-1">
                  Нажмите для управления профилями и PIN
                </div>
              </button>
            </section>

            {/* By Teacher & By Class */}
            <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                <div className="p-4 border-b border-slate-200 flex items-center justify-between">
                  <h2 className="font-bold text-slate-900">Активность учителей</h2>
                  <span className="text-xs text-slate-500">
                    Клик — фильтр архива
                  </span>
                </div>
                {!analytics || analytics.byTeacher.length === 0 ? (
                  <div className="p-6 text-sm text-slate-500 text-center">
                    В архиве пока нет завершённых тестов
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {analytics.byTeacher.map((t) => (
                      <button
                        key={t.teacherName}
                        type="button"
                        onClick={() => {
                          setResTeacher(
                            t.teacherName === "Без учителя" ? "__NONE__" : t.teacherName
                          );
                          setResClass("");
                          setTab("results");
                        }}
                        className="w-full px-4 py-3 text-left hover:bg-slate-50 flex items-center justify-between gap-3 transition"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-sm text-slate-900 truncate">
                            {t.teacherName}
                          </div>
                          <div className="text-xs text-slate-500">
                            {t.teacherSubject ? `${t.teacherSubject} • ` : ""}
                            Тестов: {t.sessionsCount} • Ответов: {t.totalResponses}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <span
                            className={`inline-block px-2.5 py-0.5 rounded-full border text-xs font-bold ${getScoreBadge(
                              t.avgScorePercent
                            )}`}
                          >
                            {t.avgScorePercent}%
                          </span>
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            {formatDateRu(t.lastSessionAt).slice(0, 10)}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                <div className="p-4 border-b border-slate-200 flex items-center justify-between">
                  <h2 className="font-bold text-slate-900">Успеваемость по классам</h2>
                  <span className="text-xs text-slate-500">
                    Клик — фильтр архива
                  </span>
                </div>
                {!analytics || analytics.byClass.length === 0 ? (
                  <div className="p-6 text-sm text-slate-500 text-center">
                    В архиве пока нет данных по классам
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {analytics.byClass.map((c) => (
                      <button
                        key={c.className}
                        type="button"
                        onClick={() => {
                          setResClass(c.className);
                          setResTeacher("");
                          setTab("results");
                        }}
                        className="w-full px-4 py-3 text-left hover:bg-slate-50 flex items-center justify-between gap-3 transition"
                      >
                        <div>
                          <div className="font-semibold text-sm text-slate-900">
                            Класс {c.className}
                          </div>
                          <div className="text-xs text-slate-500">
                            Тестов: {c.sessionsCount} • Верно: {c.totalCorrect} • Ошибок:{" "}
                            {c.totalWrong}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <span
                            className={`inline-block px-2.5 py-0.5 rounded-full border text-xs font-bold ${getScoreBadge(
                              c.avgScorePercent
                            )}`}
                          >
                            {c.avgScorePercent}%
                          </span>
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            {formatDateRu(c.lastSessionAt).slice(0, 10)}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </section>

            {/* Recent archived tests */}
            <section className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="p-4 border-b border-slate-200 flex items-center justify-between">
                <h2 className="font-bold text-slate-900">Последние сохранённые тесты</h2>
                <button
                  type="button"
                  onClick={() => setTab("results")}
                  className="text-xs font-semibold text-indigo-600 hover:underline"
                >
                  Весь архив →
                </button>
              </div>
              {results.length === 0 ? (
                <div className="p-6 text-sm text-slate-500 text-center">
                  Архив пока пуст. Как только сессия будет закрыта (вручную или через 24 часа), её подробные результаты появятся здесь.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {results.slice(0, 5).map((r) => (
                    <div
                      key={r.id}
                      className="p-4 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-100">
                            {r.sessionCode}
                          </span>
                          <span className="font-semibold text-sm text-slate-900">
                            {r.className} — {r.quizTitle}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500">
                          Учитель:{" "}
                          <strong className="text-slate-700">
                            {r.teacherName ?? "Не указан"}
                          </strong>{" "}
                          • {formatDateRu(r.startedAt)} • Участие: {r.participatedStudents}/
                          {r.totalStudents}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2.5 py-0.5 rounded-full border text-xs font-bold ${getScoreBadge(
                            r.avgScorePercent
                          )}`}
                        >
                          {r.avgScorePercent}%
                        </span>
                        <button
                          type="button"
                          disabled={detailLoadingId === r.id}
                          onClick={() => handleOpenArchiveDetail(r.id)}
                          className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium inline-flex items-center gap-1"
                        >
                          <FileSearch className="w-3.5 h-3.5" />
                          {detailLoadingId === r.id ? "Загрузка..." : "Разбор"}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* TAB 2: SESSIONS */}
        {tab === "sessions" && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-indigo-50/70 border border-indigo-200 p-4 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm text-indigo-950">
              <div className="flex items-start gap-2.5">
                <Clock className="w-5 h-5 text-indigo-600 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold">Правило жизни сессии — 24 часа</div>
                  <p className="text-xs text-indigo-800 mt-0.5">
                    После запуска сессия активна ровно сутки, затем автоматически закрывается, а все вопросы, ответы и ошибки сохраняются в архив. Вы также можете закрыть любую открытую сессию прямо сейчас.
                  </p>
                </div>
              </div>

              {activeSessions.length > 0 && (
                <button
                  type="button"
                  onClick={handleCloseAllActive}
                  className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold shrink-0 transition"
                >
                  Закрыть все открытые ({activeSessions.length})
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex bg-white border border-slate-200 p-1 rounded-xl text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setSessionFilter("ACTIVE")}
                  className={`px-3 py-1.5 rounded-lg transition ${
                    sessionFilter === "ACTIVE"
                      ? "bg-emerald-600 text-white"
                      : "text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  Открытые ({activeSessions.length})
                </button>
                <button
                  type="button"
                  onClick={() => setSessionFilter("ALL")}
                  className={`px-3 py-1.5 rounded-lg transition ${
                    sessionFilter === "ALL"
                      ? "bg-slate-900 text-white"
                      : "text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  Все недавние ({sessions.length})
                </button>
                <button
                  type="button"
                  onClick={() => setSessionFilter("FINISHED")}
                  className={`px-3 py-1.5 rounded-lg transition ${
                    sessionFilter === "FINISHED"
                      ? "bg-slate-700 text-white"
                      : "text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  Завершённые ({sessions.length - activeSessions.length})
                </button>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
              {visibleSessions.length === 0 ? (
                <div className="p-10 text-center text-sm text-slate-500">
                  {sessionFilter === "ACTIVE"
                    ? "Сейчас нет открытых сессий."
                    : "Сессий по выбранному фильтру нет."}
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {visibleSessions.map((s) => {
                    const isActive = s.status === "ACTIVE";
                    const reasonBadge = getCloseReasonBadge(s.closeReason);
                    return (
                      <div
                        key={s.id}
                        className="p-4 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-50/80"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-800">
                              {s.code}
                            </span>
                            {isActive ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse" />
                                Открыта • осталось {formatRemaining(s.remainingMs)}
                              </span>
                            ) : (
                              <span
                                className={`px-2 py-0.5 rounded-full border text-xs font-semibold ${reasonBadge.cls}`}
                              >
                                Завершена ({reasonBadge.label})
                              </span>
                            )}
                            {s.isArchived && (
                              <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 text-[11px] font-semibold">
                                В архиве
                              </span>
                            )}
                          </div>

                          <div className="font-bold text-slate-900 text-sm sm:text-base">
                            {s.className} — {s.quizTitle}
                            {s.quizSubject ? (
                              <span className="font-normal text-slate-500 text-xs ml-2">
                                ({s.quizSubject})
                              </span>
                            ) : null}
                          </div>

                          <div className="text-xs text-slate-500 flex flex-wrap gap-x-3 gap-y-0.5">
                            <span>
                              Учитель:{" "}
                              <strong className="text-slate-700">
                                {s.teacherName ?? "Не указан"}
                              </strong>
                            </span>
                            <span>Запуск: {formatDateRu(s.createdAt)}</span>
                            {isActive ? (
                              <span>Автозакрытие: {formatDateRu(s.expiresAt)}</span>
                            ) : (
                              s.closedAt && <span>Закрыта: {formatDateRu(s.closedAt)}</span>
                            )}
                            <span>
                              Ответов: <strong>{s.responsesCount}</strong> • Вопросов:{" "}
                              {s.totalQuestions} • Учеников: {s.totalStudents}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                          {isActive && (
                            <button
                              type="button"
                              onClick={() => handleCloseSession(s.code)}
                              className="px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white transition"
                            >
                              Закрыть и сохранить
                            </button>
                          )}
                          {isActive && (
                            <Link
                              href={`/board/${s.code}`}
                              className="px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-100 text-slate-700 inline-flex items-center gap-1"
                            >
                              <Monitor className="w-3.5 h-3.5" /> Доска
                            </Link>
                          )}
                          <Link
                            href={`/report/${s.code}`}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white"
                          >
                            Отчёт
                          </Link>
                          <button
                            type="button"
                            onClick={() => handleDeleteLiveSession(s)}
                            title="Удалить из списка недавних (результаты с ответами останутся в архиве)"
                            className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: ARCHIVE RESULTS */}
        {tab === "results" && (
          <div className="space-y-4">
            {/* Filters */}
            <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
                <div className="lg:col-span-2 relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={resSearch}
                    onChange={(e) => setResSearch(e.target.value)}
                    placeholder="Поиск: тест, вопрос, учитель, код..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm"
                  />
                </div>

                <select
                  value={resTeacher}
                  onChange={(e) => setResTeacher(e.target.value)}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm bg-white"
                >
                  <option value="">Все учителя</option>
                  {filterOptions.teachers.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                  <option value="__NONE__">Без учителя (гость)</option>
                </select>

                <select
                  value={resClass}
                  onChange={(e) => setResClass(e.target.value)}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm bg-white"
                >
                  <option value="">Все классы</option>
                  {filterOptions.classes.map((c) => (
                    <option key={c} value={c}>
                      Класс {c}
                    </option>
                  ))}
                </select>

                <select
                  value={resSubject}
                  onChange={(e) => setResSubject(e.target.value)}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm bg-white"
                >
                  <option value="">Все предметы</option>
                  {filterOptions.subjects.map((subj) => (
                    <option key={subj} value={subj}>
                      {subj}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={handleExportArchiveCsv}
                  disabled={results.length === 0}
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-40"
                >
                  <Download className="w-4 h-4" /> Сводка CSV
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-slate-500">Период:</span>
                  <input
                    type="date"
                    value={resFrom}
                    onChange={(e) => setResFrom(e.target.value)}
                    className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs"
                  />
                  <span className="text-slate-400">—</span>
                  <input
                    type="date"
                    value={resTo}
                    onChange={(e) => setResTo(e.target.value)}
                    className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs"
                  />
                  {(resSearch || resTeacher || resClass || resSubject || resFrom || resTo) && (
                    <button
                      type="button"
                      onClick={() => {
                        setResSearch("");
                        setResTeacher("");
                        setResClass("");
                        setResSubject("");
                        setResFrom("");
                        setResTo("");
                      }}
                      className="text-indigo-600 font-semibold hover:underline ml-1"
                    >
                      Сбросить фильтры
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3 text-slate-600">
                  <span>
                    Найдено: <strong>{filteredResultsStats.count}</strong>
                  </span>
                  <span>
                    Средний балл: <strong>{filteredResultsStats.avg}%</strong>
                  </span>
                  <span className="text-emerald-700 font-medium">
                    Верно: {filteredResultsStats.correct}
                  </span>
                  <span className="text-rose-700 font-medium">
                    Ошибок: {filteredResultsStats.wrong}
                  </span>
                </div>
              </div>
            </section>

            {/* Results list */}
            <section className="space-y-3">
              {results.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
                  По заданным фильтрам результатов не найдено.
                </div>
              ) : (
                results.map((r) => {
                  const reason = getCloseReasonBadge(r.closeReason);
                  return (
                    <div
                      key={r.id}
                      className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-3 hover:border-indigo-200 transition"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-mono font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-800">
                              {r.sessionCode}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-semibold">
                              Класс {r.className}
                            </span>
                            {r.quizSubject && (
                              <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                                {r.quizSubject}
                              </span>
                            )}
                            <span
                              className={`px-2 py-0.5 rounded-full border font-medium ${reason.cls}`}
                            >
                              {reason.label}
                            </span>
                            <span className="text-slate-400">
                              {formatDateRu(r.startedAt)}
                            </span>
                          </div>

                          <h3 className="text-base font-bold text-slate-900">
                            {r.quizTitle}
                          </h3>

                          <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-4 gap-y-1">
                            <span>
                              Провёл:{" "}
                              <strong className="text-slate-900">
                                {r.teacherName
                                  ? `${r.teacherName}${r.teacherSubject ? ` (${r.teacherSubject})` : ""}`
                                  : "Не указан"}
                              </strong>
                            </span>
                            <span>
                              Вопросов: <strong>{r.totalQuestions}</strong>
                            </span>
                            <span>
                              Участвовали:{" "}
                              <strong>
                                {r.participatedStudents}/{r.totalStudents}
                              </strong>
                            </span>
                            <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                              <CheckCircle2 className="w-3.5 h-3.5" /> {r.totalCorrect} верно
                            </span>
                            <span className="inline-flex items-center gap-1 text-rose-700 font-medium">
                              <XCircle className="w-3.5 h-3.5" /> {r.totalWrong} ошибок
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <span
                            className={`px-3 py-1 rounded-full border text-sm font-extrabold ${getScoreBadge(
                              r.avgScorePercent
                            )}`}
                          >
                            {r.avgScorePercent}%
                          </span>
                          <button
                            type="button"
                            disabled={detailLoadingId === r.id}
                            onClick={() => handleOpenArchiveDetail(r.id)}
                            className="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition"
                          >
                            <FileSearch className="w-4 h-4" />
                            {detailLoadingId === r.id
                              ? "Загрузка..."
                              : "Вопросы и ошибки"}
                          </button>
                          <Link
                            href={`/report/${r.sessionCode}`}
                            className="px-3 py-1.5 rounded-xl border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-semibold"
                          >
                            Полный отчёт
                          </Link>
                          <button
                            type="button"
                            onClick={() => handleDeleteArchive(r)}
                            title="Удалить из архива"
                            className="p-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {r.hardestQuestion && (
                        <div className="pt-2 border-t border-slate-100 text-xs text-slate-600 flex flex-wrap items-center gap-2">
                          <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-700 font-bold">
                            Самый сложный В{r.hardestQuestion.order} (
                            {r.hardestQuestion.accuracyPercent}% верно,{" "}
                            {r.hardestQuestion.wrongCount} ош.)
                          </span>
                          <span className="truncate">{r.hardestQuestion.text}</span>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </section>
          </div>
        )}

        {/* TAB 4: QUIZZES TABLE */}
        {tab === "quizzes" && (
          <div className="space-y-4">
            <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                <div className="lg:col-span-2 relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={quizSearch}
                    onChange={(e) => setQuizSearch(e.target.value)}
                    placeholder="Поиск по названию, предмету или автору..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm"
                  />
                </div>

                <select
                  value={quizAuthor}
                  onChange={(e) => setQuizAuthor(e.target.value)}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm bg-white"
                >
                  <option value="">Все авторы</option>
                  {quizFilterOptions.authors.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                  <option value="__NONE__">Без автора</option>
                </select>

                <select
                  value={quizSubject}
                  onChange={(e) => setQuizSubject(e.target.value)}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm bg-white"
                >
                  <option value="">Все предметы</option>
                  {quizFilterOptions.subjects.map((subj) => (
                    <option key={subj} value={subj}>
                      {subj}
                    </option>
                  ))}
                </select>

                <select
                  value={quizVisibility}
                  onChange={(e) =>
                    setQuizVisibility(e.target.value as "all" | "shared" | "private")
                  }
                  className="rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm bg-white"
                >
                  <option value="all">Любой доступ</option>
                  <option value="shared">Только общие</option>
                  <option value="private">Только личные</option>
                </select>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                <div>
                  Показано тестов: <strong>{filteredQuizzes.length}</strong> из{" "}
                  <strong>{quizzes.length}</strong> • Всего вопросов:{" "}
                  <strong>
                    {filteredQuizzes.reduce((acc, q) => acc + q.questionsCount, 0)}
                  </strong>
                </div>
                {(quizSearch || quizAuthor || quizSubject || quizVisibility !== "all") && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuizSearch("");
                      setQuizAuthor("");
                      setQuizSubject("");
                      setQuizVisibility("all");
                    }}
                    className="text-indigo-600 font-semibold hover:underline"
                  >
                    Сбросить фильтры
                  </button>
                )}
              </div>
            </section>

            <section className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
              {filteredQuizzes.length === 0 ? (
                <div className="p-10 text-center text-sm text-slate-500">
                  Созданных тестов по выбранному фильтру не найдено.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs sm:text-sm">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                        <th className="py-3 px-4 font-semibold">Название теста</th>
                        <th className="py-3 px-4 font-semibold">Предмет</th>
                        <th className="py-3 px-4 font-semibold">Автор</th>
                        <th className="py-3 px-4 font-semibold text-center">Вопросов</th>
                        <th className="py-3 px-4 font-semibold text-center">Запусков</th>
                        <th className="py-3 px-4 font-semibold">Доступ</th>
                        <th className="py-3 px-4 font-semibold">Создан</th>
                        <th className="py-3 px-4 font-semibold text-right">Действия</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredQuizzes.map((q) => (
                        <tr key={q.id} className="hover:bg-slate-50/80 transition">
                          <td className="py-3 px-4 font-semibold text-slate-900 max-w-xs">
                            <button
                              type="button"
                              onClick={() => handleOpenQuizPreview(q.id)}
                              className="text-left hover:text-indigo-600 transition break-words"
                            >
                              {q.title}
                            </button>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            {q.subject ? (
                              <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-xs font-medium">
                                {q.subject}
                              </span>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            {q.teacherName ? (
                              <div>
                                <div className="font-medium text-slate-800">
                                  {q.teacherName}
                                </div>
                                {q.teacherSubject && (
                                  <div className="text-[11px] text-slate-400">
                                    {q.teacherSubject}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="text-slate-400 text-xs">Не указан</span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-center font-mono font-bold text-slate-800">
                            {q.questionsCount}
                          </td>
                          <td className="py-3 px-4 text-center font-mono text-slate-600">
                            {q.sessionsCount}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => handleToggleQuizShared(q)}
                              title="Нажмите, чтобы переключить доступ (общий / личный)"
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-xs font-semibold transition ${
                                q.isShared
                                  ? "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100"
                                  : "bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200"
                              }`}
                            >
                              {q.isShared ? (
                                <>
                                  <Globe className="w-3 h-3" /> Общий
                                </>
                              ) : (
                                <>
                                  <Lock className="w-3 h-3" /> Личный
                                </>
                              )}
                            </button>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap text-xs text-slate-500">
                            {formatDateRu(q.createdAt)}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={quizLoadingId === q.id}
                                onClick={() => handleOpenQuizPreview(q.id)}
                                className="px-2.5 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold inline-flex items-center gap-1"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                {quizLoadingId === q.id ? "..." : "Вопросы"}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteQuizAdmin(q)}
                                title="Удалить тест (результаты проведённых опросов сохранятся в архиве)"
                                className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        )}

        {/* TAB 5: TEACHERS */}
        {tab === "teachers" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Add teacher form */}
            <form
              onSubmit={handleAddTeacher}
              className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4 h-fit"
            >
              <div className="flex items-center gap-2">
                <UserPlus className="w-5 h-5 text-indigo-600" />
                <h2 className="font-bold text-base text-slate-900">
                  Добавить учителя
                </h2>
              </div>

              <label className="block text-xs">
                <span className="block text-slate-600 font-medium mb-1">ФИО</span>
                <input
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Например: Анна Петрова"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </label>

              <label className="block text-xs">
                <span className="block text-slate-600 font-medium mb-1">Предмет</span>
                <input
                  required
                  value={newSubject}
                  onChange={(e) => setNewSubject(e.target.value)}
                  placeholder="Математика"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </label>

              <div className="text-xs">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-slate-600 font-medium">PIN-код (4+ символа)</span>
                  <button
                    type="button"
                    onClick={generateRandomPin}
                    className="text-indigo-600 hover:underline font-semibold"
                  >
                    Сгенерировать
                  </button>
                </div>
                <input
                  required
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value)}
                  placeholder="1234"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono"
                />
              </div>

              <label className="block text-xs">
                <span className="block text-slate-600 font-medium mb-1">Роль</span>
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as "TEACHER" | "ADMIN")}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  <option value="TEACHER">Учитель</option>
                  <option value="ADMIN">Администратор</option>
                </select>
              </label>

              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm inline-flex items-center justify-center gap-1.5 transition"
              >
                <Plus className="w-4 h-4" /> Добавить
              </button>
            </form>

            {/* Teachers list */}
            <div className="lg:col-span-8 space-y-3">
              <div className="bg-white rounded-2xl border border-slate-200 p-3 shadow-xs flex items-center gap-2">
                <Search className="w-4 h-4 text-slate-400 ml-1" />
                <input
                  value={teacherSearch}
                  onChange={(e) => setTeacherSearch(e.target.value)}
                  placeholder="Поиск учителя по ФИО или предмету..."
                  className="w-full text-sm focus:outline-none"
                />
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden divide-y divide-slate-100">
                {filteredTeachers.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-500">
                    Учителя не найдены.
                  </div>
                ) : (
                  filteredTeachers.map((t) => {
                    const isSelf = t.id === currentAdmin.id;
                    const isEditing = editingTeacherId === t.id;
                    const pinVisible = Boolean(visiblePins[t.id]);

                    if (isEditing) {
                      return (
                        <div key={t.id} className="p-4 bg-indigo-50/40 space-y-3">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <input
                              value={editForm.fullName}
                              onChange={(e) =>
                                setEditForm((f) => ({ ...f, fullName: e.target.value }))
                              }
                              placeholder="ФИО"
                              className="rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                            />
                            <input
                              value={editForm.subject}
                              onChange={(e) =>
                                setEditForm((f) => ({ ...f, subject: e.target.value }))
                              }
                              placeholder="Предмет"
                              className="rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                            />
                            <input
                              value={editForm.pinCode}
                              onChange={(e) =>
                                setEditForm((f) => ({ ...f, pinCode: e.target.value }))
                              }
                              placeholder="PIN-код"
                              className="rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono bg-white"
                            />
                            <select
                              value={editForm.role}
                              onChange={(e) =>
                                setEditForm((f) => ({
                                  ...f,
                                  role: e.target.value as "TEACHER" | "ADMIN",
                                }))
                              }
                              className="rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                            >
                              <option value="TEACHER">Учитель</option>
                              <option value="ADMIN">Администратор</option>
                            </select>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleSaveTeacherEdit(t.id)}
                              className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1"
                            >
                              <Save className="w-3.5 h-3.5" /> Сохранить
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingTeacherId(null)}
                              className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-600 text-xs font-medium"
                            >
                              Отмена
                            </button>
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={t.id}
                        className="p-4 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50/70"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-sm text-slate-900">
                              {t.fullName}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                t.role === "ADMIN"
                                  ? "bg-indigo-100 text-indigo-800"
                                  : "bg-slate-100 text-slate-600"
                              }`}
                            >
                              {t.role === "ADMIN" ? "Админ" : "Учитель"}
                            </span>
                            {isSelf && (
                              <span className="text-[11px] text-emerald-700 font-semibold">
                                (это вы)
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                            <span>Предмет: {t.subject}</span>
                            <span className="inline-flex items-center gap-1">
                              PIN:{" "}
                              <strong className="font-mono text-slate-800">
                                {pinVisible ? t.pinCode : "••••"}
                              </strong>
                              <button
                                type="button"
                                onClick={() =>
                                  setVisiblePins((prev) => ({
                                    ...prev,
                                    [t.id]: !prev[t.id],
                                  }))
                                }
                                className="text-slate-400 hover:text-indigo-600"
                                title={pinVisible ? "Скрыть PIN" : "Показать PIN"}
                              >
                                {pinVisible ? (
                                  <EyeOff className="w-3.5 h-3.5" />
                                ) : (
                                  <Eye className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </span>
                            <span>Тестов: {t._count.quizzes}</span>
                            <span>
                              Сессий: {t._count.sessions} (в архиве: {t.archivedSessionsCount})
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 text-xs">
                          <button
                            type="button"
                            onClick={() => startEditTeacher(t)}
                            className="px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-100 text-slate-700 font-medium inline-flex items-center gap-1"
                          >
                            <Edit3 className="w-3.5 h-3.5" /> Изменить
                          </button>
                          <button
                            type="button"
                            disabled={isSelf}
                            onClick={() => handleDeleteTeacher(t)}
                            title={
                              isSelf
                                ? "Нельзя удалить свой аккаунт"
                                : "Удалить учителя (результаты тестов сохранятся в архиве)"
                            }
                            className="px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 font-medium inline-flex items-center gap-1 disabled:opacity-40"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Удалить
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        )}
      </main>

      {selectedArchive && (
        <ArchiveDetailModal
          record={selectedArchive}
          onClose={() => setSelectedArchive(null)}
        />
      )}

      {selectedQuiz && (
        <QuizPreviewModal
          quiz={selectedQuiz}
          onClose={() => setSelectedQuiz(null)}
        />
      )}
    </div>
  );
}
