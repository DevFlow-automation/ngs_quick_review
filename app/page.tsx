"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { KeyRound, LogIn, Shield, UserPlus } from "lucide-react";
import { parseQuizFromClipboard, type OptionLetter } from "@/lib/quizParser";

interface Teacher {
  id: string;
  fullName: string;
  subject: string;
  role: "TEACHER" | "ADMIN";
}

interface Student {
  id: string;
  fullName: string;
  markerId: number;
}

interface ClassItem {
  id: string;
  name: string;
  students: Student[];
}

interface QuizItem {
  id: string;
  title: string;
  subject: string | null;
  isShared: boolean;
  teacherId: string | null;
  teacher: { id: string; fullName: string } | null;
  _count: { questions: number };
}

interface SessionItem {
  id: string;
  code: string;
  status: "ACTIVE" | "FINISHED";
  teacherId: string | null;
  createdAt: string;
  expiresAt?: string;
  remainingMs?: number;
  class: { name: string };
  quiz: { title: string; subject: string | null };
  teacher: { fullName: string; subject?: string } | null;
  _count: { responses: number };
}

function formatRemainingShort(ms?: number): string {
  if (!ms || ms <= 0) return "истекла";
  const mins = Math.floor(ms / 60000);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}ч ${m}м` : `${m}м`;
}

interface DraftQuestion {
  text: string;
  optionA: string;
  optionB: string;
  optionC: string;
  optionD: string;
  correctOption: OptionLetter;
  needsCorrectReview?: boolean;
}

function emptyQuestion(): DraftQuestion {
  return {
    text: "",
    optionA: "",
    optionB: "",
    optionC: "",
    optionD: "",
    correctOption: "A",
  };
}

export default function HomePage() {
  const [tab, setTab] = useState<"launch" | "quiz" | "classes">("launch");

  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [currentTeacher, setCurrentTeacher] = useState<Teacher | null>(null);
  const [selectedTeacherId, setSelectedTeacherId] = useState("");
  const [loginPin, setLoginPin] = useState("");
  const [showNewTeacher, setShowNewTeacher] = useState(false);
  const [newTeacherName, setNewTeacherName] = useState("");
  const [newTeacherSubject, setNewTeacherSubject] = useState("");
  const [newTeacherPin, setNewTeacherPin] = useState("");

  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [quizzes, setQuizzes] = useState<QuizItem[]>([]);
  const [sessions, setSessions] = useState<SessionItem[]>([]);

  const [selectedClassId, setSelectedClassId] = useState("");
  const [selectedQuizId, setSelectedQuizId] = useState("");
  const [createdSessionCode, setCreatedSessionCode] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [quizTitle, setQuizTitle] = useState("");
  const [quizSubject, setQuizSubject] = useState("");
  const [quizShared, setQuizShared] = useState(true);
  const [bulkText, setBulkText] = useState("");
  const [bulkHtml, setBulkHtml] = useState("");
  const [parseWarnings, setParseWarnings] = useState<string[]>([]);
  const [questions, setQuestions] = useState<DraftQuestion[]>([emptyQuestion()]);

  const [newClassName, setNewClassName] = useState("");
  const [newClassStudents, setNewClassStudents] = useState("");
  const [bulkClassesText, setBulkClassesText] = useState("");
  const [expandedClassId, setExpandedClassId] = useState<string | null>(null);
  const [joinCode, setJoinCode] = useState("");
  const [sessionListFilter, setSessionListFilter] = useState<"all" | "active">("all");
  const pinInputRef = useRef<HTMLInputElement | null>(null);

  const loadAll = useCallback(
    async (teacherId?: string) => {
      const [tRes, cRes, qRes, sRes] = await Promise.all([
        fetch("/api/teachers", { cache: "no-store" }),
        fetch("/api/classes", { cache: "no-store" }),
        fetch(`/api/quizzes${teacherId ? `?teacherId=${teacherId}` : ""}`, {
          cache: "no-store",
        }),
        teacherId
          ? fetch(`/api/sessions?teacherId=${encodeURIComponent(teacherId)}`, {
              cache: "no-store",
            })
          : Promise.resolve(null),
      ]);

      if (tRes.ok) {
        const tData: Teacher[] = await tRes.json();
        setTeachers(tData);
        if (tData.length > 0 && !selectedTeacherId) setSelectedTeacherId(tData[0].id);
      }
      if (cRes.ok) {
        const cData: ClassItem[] = await cRes.json();
        setClasses(cData);
        if (cData.length > 0 && !selectedClassId) setSelectedClassId(cData[0].id);
      }
      if (qRes.ok) {
        const qData: QuizItem[] = await qRes.json();
        setQuizzes(qData);
        if (qData.length > 0 && !selectedQuizId) setSelectedQuizId(qData[0].id);
      }
      if (sRes && sRes.ok) {
        setSessions(await sRes.json());
      } else if (!teacherId) {
        setSessions([]);
      }
    },
    [selectedClassId, selectedQuizId, selectedTeacherId]
  );

  useEffect(() => {
    let saved: Teacher | null = null;
    try {
      const raw = localStorage.getItem("school_plickers_teacher");
      if (raw) saved = JSON.parse(raw);
    } catch {
      saved = null;
    }
    if (saved) setCurrentTeacher(saved);
    loadAll(saved?.id);
  }, [loadAll]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setStatusMsg(null);
    const res = await fetch("/api/teachers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "login", teacherId: selectedTeacherId, pinCode: loginPin }),
    });
    const data = await res.json();
    if (!res.ok) {
      setStatusMsg(data.error || "Ошибка входа");
      return;
    }
    setCurrentTeacher(data);
    setLoginPin("");
    try {
      localStorage.setItem("school_plickers_teacher", JSON.stringify(data));
    } catch {}
    loadAll(data.id);
  }

  async function handleCreateTeacher(e: React.FormEvent) {
    e.preventDefault();
    setStatusMsg(null);
    const res = await fetch("/api/teachers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fullName: newTeacherName,
        subject: newTeacherSubject,
        pinCode: newTeacherPin,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setStatusMsg(data.error || "Ошибка регистрации");
      return;
    }
    setCurrentTeacher(data);
    setSelectedTeacherId(data.id);
    setShowNewTeacher(false);
    setNewTeacherName("");
    setNewTeacherSubject("");
    setNewTeacherPin("");
    setStatusMsg(`Профиль «${data.fullName}» успешно зарегистрирован.`);
    try {
      localStorage.setItem("school_plickers_teacher", JSON.stringify(data));
    } catch {}
    loadAll(data.id);
  }

  async function handleLogout() {
    setCurrentTeacher(null);
    setSessions([]);
    setCreatedSessionCode(null);
    try {
      localStorage.removeItem("school_plickers_teacher");
    } catch {}
    await fetch("/api/teachers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "logout" }),
    }).catch(() => {});
    loadAll();
  }

  async function handleCloseSession(code: string) {
    setStatusMsg(null);
    const res = await fetch(`/api/sessions/${code}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "FINISHED" }),
    });
    const data = await res.json();
    if (!res.ok) {
      setStatusMsg(data.error || "Не удалось завершить сессию");
      return;
    }
    setStatusMsg(`Сессия ${code} завершена, результаты сохранены в архив.`);
    loadAll(currentTeacher?.id);
  }

  async function handleLaunchSession() {
    setStatusMsg(null);
    const res = await fetch("/api/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        classId: selectedClassId,
        quizId: selectedQuizId,
        teacherId: currentTeacher?.id,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setStatusMsg(data.error || "Ошибка запуска");
      return;
    }
    setCreatedSessionCode(data.code);
    loadAll(currentTeacher?.id);
  }

  async function handleDeleteSession(code: string) {
    if (!currentTeacher) return;
    setStatusMsg(null);
    const res = await fetch(`/api/sessions/${code}?teacherId=${currentTeacher.id}`, {
      method: "DELETE",
    });
    const data = await res.json();
    if (!res.ok) {
      setStatusMsg(data.error || "Не удалось удалить опрос");
      return;
    }
    if (createdSessionCode === code) setCreatedSessionCode(null);
    loadAll(currentTeacher.id);
  }

  async function handleDeleteQuiz(id: string) {
    if (!currentTeacher) return;
    setStatusMsg(null);
    const res = await fetch(`/api/quizzes/${id}?teacherId=${currentTeacher.id}`, {
      method: "DELETE",
    });
    const data = await res.json();
    if (!res.ok) {
      setStatusMsg(data.error || "Не удалось удалить тест");
      return;
    }
    if (selectedQuizId === id) setSelectedQuizId("");
    loadAll(currentTeacher.id);
  }

  function applyParsedQuiz(text: string, html?: string, isAutoPaste = false) {
    const result = parseQuizFromClipboard(text, html);
    if (result.questions.length === 0) {
      setParseWarnings([]);
      if (!isAutoPaste) {
        setStatusMsg(
          "Не удалось распознать вопросы. Вставьте текст с вопросами и вариантами ответов (A/B/C/D, А/Б/В/Г, 1-4 или таблицу из Excel)."
        );
      }
      return;
    }

    const mapped: DraftQuestion[] = result.questions.map((q) => ({
      text: q.text,
      optionA: q.optionA,
      optionB: q.optionB,
      optionC: q.optionC,
      optionD: q.optionD,
      correctOption: q.correctOption,
      needsCorrectReview: !q.correctDetected,
    }));

    setQuestions(mapped);
    setParseWarnings(result.warnings);

    if (result.detectedTitle && !quizTitle.trim()) {
      setQuizTitle(result.detectedTitle);
    }

    const needReviewCount = mapped.filter((q) => q.needsCorrectReview).length;
    const notes: string[] = [];
    if (result.usedHtmlStyles) {
      notes.push("ответы определены по форматированию");
    }
    if (needReviewCount > 0) {
      notes.push(`проверьте правильный ответ в ${needReviewCount} вопр.`);
    }

    setStatusMsg(
      `Распознано вопросов: ${mapped.length}${notes.length > 0 ? ` (${notes.join(", ")})` : ""}`
    );
  }

  function handleParseBulk() {
    applyParsedQuiz(bulkText, bulkHtml || undefined, false);
  }

  function handleBulkPaste(e: React.ClipboardEvent<HTMLTextAreaElement>) {
    const plain = e.clipboardData.getData("text/plain");
    const html = e.clipboardData.getData("text/html");
    if (!plain) return;

    // Only auto-parse when pasting multi-line / tabular / substantial quiz text
    const looksLikeQuizPaste = plain.includes("\n") || plain.includes("\t") || plain.length >= 30;
    if (!looksLikeQuizPaste) return;

    e.preventDefault();
    const target = e.currentTarget;
    const start = target.selectionStart ?? bulkText.length;
    const end = target.selectionEnd ?? bulkText.length;
    const nextText = bulkText.slice(0, start) + plain + bulkText.slice(end);

    setBulkText(nextText);
    setBulkHtml(html || "");
    applyParsedQuiz(nextText, html || undefined, true);
  }

  async function handleSaveQuiz(e: React.FormEvent) {
    e.preventDefault();
    setStatusMsg(null);
    const payloadQuestions = questions.map((q) => ({
      text: q.text,
      optionA: q.optionA,
      optionB: q.optionB,
      optionC: q.optionC,
      optionD: q.optionD,
      correctOption: q.correctOption,
    }));
    const res = await fetch("/api/quizzes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: quizTitle,
        subject: quizSubject || currentTeacher?.subject,
        teacherId: currentTeacher?.id,
        isShared: quizShared,
        questions: payloadQuestions,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setStatusMsg(data.error || "Ошибка сохранения теста");
      return;
    }
    setQuizTitle("");
    setBulkText("");
    setBulkHtml("");
    setParseWarnings([]);
    setQuestions([emptyQuestion()]);
    setSelectedQuizId(data.id);
    setTab("launch");
    setStatusMsg("Тест сохранён!");
    loadAll(currentTeacher?.id);
  }

  async function handleCreateClass(e: React.FormEvent) {
    e.preventDefault();
    setStatusMsg(null);
    const students = newClassStudents.split("\n");
    const res = await fetch("/api/classes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: newClassName,
        students,
        teacherId: currentTeacher?.id,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setStatusMsg(data.error || "Ошибка создания класса");
      return;
    }
    setNewClassName("");
    setNewClassStudents("");
    setSelectedClassId(data.id);
    setStatusMsg(`Класс ${data.name} создан (${data.students.length} уч.)`);
    loadAll(currentTeacher?.id);
  }

  async function handleBulkImportClasses(e: React.FormEvent) {
    e.preventDefault();
    if (!currentTeacher) return;
    setStatusMsg(null);

    const grouped = new Map<string, string[]>();
    const lines = bulkClassesText
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);

    for (const line of lines) {
      const parts = line
        .split(/\t|;|,/)
        .map((p) => p.trim())
        .filter(Boolean);
      if (parts.length < 2) continue;
      const [className, fullName] = parts;
      const list = grouped.get(className) || [];
      list.push(fullName);
      grouped.set(className, list);
    }

    const classesPayload = Array.from(grouped.entries()).map(([name, students]) => ({
      name,
      students,
    }));

    if (classesPayload.length === 0) {
      setStatusMsg("Не найдено строк формата: Класс [Tab] ФИО");
      return;
    }

    const res = await fetch("/api/classes/bulk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ teacherId: currentTeacher.id, classes: classesPayload }),
    });
    const data = await res.json();
    if (!res.ok) {
      setStatusMsg(data.error || "Ошибка импорта");
      return;
    }

    setBulkClassesText("");
    setStatusMsg(
      `Импортировано классов: ${data.createdCount} (пропущено дублей: ${data.skippedCount})`
    );
    loadAll(currentTeacher.id);
  }

  async function handleDeleteClass(id: string) {
    if (!currentTeacher) return;
    setStatusMsg(null);
    const res = await fetch(`/api/classes/${id}?teacherId=${currentTeacher.id}`, {
      method: "DELETE",
    });
    const data = await res.json();
    if (!res.ok) {
      setStatusMsg(data.error || "Не удалось удалить класс");
      return;
    }
    if (selectedClassId === id) setSelectedClassId("");
    setStatusMsg("Класс удалён");
    loadAll(currentTeacher.id);
  }

  const isAdmin = currentTeacher?.role === "ADMIN";
  const selectedQuizObj = quizzes.find((q) => q.id === selectedQuizId);
  const canDeleteSelectedQuiz =
    Boolean(currentTeacher) &&
    Boolean(selectedQuizObj) &&
    (isAdmin || selectedQuizObj?.teacherId === currentTeacher?.id);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20">
        <div className="max-w-6xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center font-bold">
              Q
            </div>
            <div>
              <h1 className="font-bold text-slate-900 leading-tight">NGS Quick Review</h1>
              <p className="text-xs text-slate-500">Быстрая проверка знаний по ArUco-карточкам</p>
            </div>
          </div>

          <nav className="flex bg-slate-100 p-1 rounded-xl text-sm">
            <button
              type="button"
              onClick={() => setTab("launch")}
              className={`px-3.5 py-1.5 rounded-lg font-medium transition ${
                tab === "launch" ? "bg-white shadow-sm text-slate-900" : "text-slate-600"
              }`}
            >
              Запуск опроса
            </button>
            <button
              type="button"
              onClick={() => setTab("quiz")}
              className={`px-3.5 py-1.5 rounded-lg font-medium transition ${
                tab === "quiz" ? "bg-white shadow-sm text-slate-900" : "text-slate-600"
              }`}
            >
              Создать тест
            </button>
            <button
              type="button"
              onClick={() => setTab("classes")}
              className={`px-3.5 py-1.5 rounded-lg font-medium transition ${
                tab === "classes" ? "bg-white shadow-sm text-slate-900" : "text-slate-600"
              }`}
            >
              Классы
            </button>
            <Link
              href="/cards"
              className="px-3.5 py-1.5 rounded-lg font-medium text-slate-600 hover:text-slate-900 transition"
            >
              Карточки
            </Link>
            {isAdmin && (
              <Link
                href="/admin"
                className="px-3.5 py-1.5 rounded-lg font-semibold bg-indigo-600 text-white hover:bg-indigo-700 transition"
              >
                Админ-панель
              </Link>
            )}
          </nav>

          <div className="text-sm">
            {currentTeacher ? (
              <div className="flex items-center gap-2.5">
                <span className="px-3 py-1 rounded-lg bg-indigo-50 text-indigo-700 font-medium">
                  {currentTeacher.fullName} ({isAdmin ? "Админ" : currentTeacher.subject})
                </span>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="text-xs text-slate-500 hover:text-rose-600"
                >
                  Выйти
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => pinInputRef.current?.focus()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-bold border border-amber-300 transition"
              >
                <LogIn className="w-3.5 h-3.5" /> Вход не выполнен
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-6 space-y-6">
        {!currentTeacher && (
          <section className="rounded-3xl bg-gradient-to-r from-indigo-600 via-indigo-600 to-violet-600 text-white p-5 sm:p-6 shadow-lg shadow-indigo-600/20 ring-4 ring-indigo-500/15 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-11 h-11 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
                  <KeyRound className="w-5 h-5 text-white" />
                </div>
                <div>
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[11px] font-extrabold uppercase tracking-wide mb-1">
                    Шаг 1 • Авторизация
                  </div>
                  <h2 className="text-lg sm:text-xl font-extrabold leading-tight">
                    Вход в профиль учителя
                  </h2>
                  <p className="text-xs sm:text-sm text-indigo-100 mt-0.5">
                    Выберите себя из списка и введите PIN-код, либо зарегистрируйте новый профиль учителя
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {!showNewTeacher ? (
                  <button
                    type="button"
                    onClick={() => {
                      setStatusMsg(null);
                      setShowNewTeacher(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white text-indigo-700 hover:bg-indigo-50 text-xs font-bold shadow-xs transition cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    {teachers.length === 0 ? "Создать администратора" : "Регистрация учителя"}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowNewTeacher(false)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs font-semibold transition cursor-pointer"
                  >
                    ← Назад ко входу
                  </button>
                )}

                {teachers.length > 0 && (
                  <Link
                    href="/admin"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs font-semibold transition"
                  >
                    <Shield className="w-3.5 h-3.5" /> Админ-панель →
                  </Link>
                )}
              </div>
            </div>

            {!showNewTeacher ? (
              <form
                onSubmit={handleLogin}
                className="flex flex-wrap items-stretch gap-2.5 bg-white/10 border border-white/20 rounded-2xl p-3 backdrop-blur-xs"
              >
                {teachers.length > 0 ? (
                  <>
                    <select
                      value={selectedTeacherId}
                      onChange={(e) => setSelectedTeacherId(e.target.value)}
                      className="flex-1 min-w-[220px] rounded-xl border border-white/30 px-3.5 py-2.5 text-sm font-medium bg-white text-slate-900 shadow-xs focus:outline-none focus:ring-2 focus:ring-amber-300"
                    >
                      {teachers.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.fullName} ({t.subject})
                        </option>
                      ))}
                    </select>
                    <input
                      ref={pinInputRef}
                      type="password"
                      placeholder="PIN-код"
                      value={loginPin}
                      onChange={(e) => setLoginPin(e.target.value)}
                      className="w-32 sm:w-36 rounded-xl border border-white/30 px-3.5 py-2.5 text-sm font-mono bg-white text-slate-900 placeholder:text-slate-400 shadow-xs focus:outline-none focus:ring-2 focus:ring-amber-300"
                    />
                    <button
                      type="submit"
                      className="px-6 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-sm font-extrabold shadow-sm inline-flex items-center justify-center gap-2 transition cursor-pointer"
                    >
                      <LogIn className="w-4 h-4" /> Войти
                    </button>
                  </>
                ) : (
                  <span className="text-xs text-indigo-100 py-1.5 px-1">
                    Пока нет профилей — нажмите «Создать администратора» справа
                  </span>
                )}
              </form>
            ) : (
              <form
                onSubmit={handleCreateTeacher}
                className="bg-white rounded-2xl p-4 text-slate-900 space-y-3"
              >
                <div className="text-sm font-bold text-slate-900">
                  {teachers.length === 0
                    ? "Создание первого администратора"
                    : "Регистрация нового учителя"}
                </div>
                <div className="flex flex-wrap items-end gap-3">
                  <label className="text-xs flex-1 min-w-[200px]">
                    <span className="block text-slate-600 mb-1">ФИО учителя</span>
                    <input
                      required
                      value={newTeacherName}
                      onChange={(e) => setNewTeacherName(e.target.value)}
                      placeholder="Например: Анна Петрова"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </label>
                  <label className="text-xs flex-1 min-w-[160px]">
                    <span className="block text-slate-600 mb-1">Предмет</span>
                    <input
                      required
                      value={newTeacherSubject}
                      onChange={(e) => setNewTeacherSubject(e.target.value)}
                      placeholder="Физика"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </label>
                  <label className="text-xs">
                    <span className="block text-slate-600 mb-1">PIN-код (от 4 символов)</span>
                    <input
                      required
                      minLength={4}
                      maxLength={12}
                      value={newTeacherPin}
                      onChange={(e) => setNewTeacherPin(e.target.value)}
                      placeholder="1234"
                      className="w-36 rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </label>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition cursor-pointer"
                  >
                    {teachers.length === 0 ? "Создать" : "Зарегистрироваться"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowNewTeacher(false)}
                    className="px-3 py-2 text-sm text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    Отмена
                  </button>
                </div>
              </form>
            )}
          </section>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            const clean = joinCode.trim().toUpperCase();
            if (clean) window.location.href = `/board/${clean}`;
          }}
          className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-wrap items-center gap-3"
        >
          <span className="text-sm font-medium text-slate-700">Быстрый вход на доску по коду:</span>
          <input
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value)}
            placeholder="Например: 8A-01"
            className="w-40 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-mono uppercase"
          />
          <button
            type="submit"
            className="px-4 py-1.5 rounded-lg bg-slate-900 text-white text-sm font-medium"
          >
            Открыть доску
          </button>
        </form>

        {statusMsg && (
          <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-900 text-sm">
            {statusMsg}
          </div>
        )}

        {tab === "launch" && (
          <div className="space-y-6">
            <section className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
              <h2 className="font-semibold text-lg">Запустить быстрый опрос на уроке</h2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
                <label className="text-sm">
                  <span className="block text-slate-600 mb-1">1. Выберите класс</span>
                  <select
                    value={selectedClassId}
                    onChange={(e) => setSelectedClassId(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white"
                  >
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.students.length} уч.)
                      </option>
                    ))}
                  </select>
                </label>

                <div className="text-sm">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-slate-600">2. Выберите тест</span>
                    {canDeleteSelectedQuiz && selectedQuizObj && (
                      <button
                        type="button"
                        onClick={() => handleDeleteQuiz(selectedQuizObj.id)}
                        className="text-xs text-rose-600 hover:underline"
                      >
                        Удалить тест
                      </button>
                    )}
                  </div>
                  <select
                    value={selectedQuizId}
                    onChange={(e) => setSelectedQuizId(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white"
                  >
                    {quizzes.map((q) => (
                      <option key={q.id} value={q.id}>
                        {q.title} ({q._count.questions} вопр.)
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  disabled={!selectedClassId || !selectedQuizId}
                  onClick={handleLaunchSession}
                  className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm disabled:opacity-50"
                >
                  Запустить опрос
                </button>
              </div>

              {createdSessionCode && (
                <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs text-emerald-700 font-semibold uppercase">
                      Сессия создана! Код:
                    </div>
                    <div className="text-2xl font-mono font-bold text-emerald-950">
                      {createdSessionCode}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Link
                      href={`/board/${createdSessionCode}`}
                      className="px-4 py-2 rounded-xl bg-slate-900 text-white text-sm font-medium"
                    >
                      Открыть доску
                    </Link>
                    <Link
                      href={`/scan/${createdSessionCode}`}
                      className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-medium"
                    >
                      Открыть сканер
                    </Link>
                  </div>
                </div>
              )}
            </section>

            <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">Мои недавние опросы</span>
                    {isAdmin && (
                      <Link
                        href="/admin"
                        className="text-xs font-medium text-indigo-600 hover:underline"
                      >
                        Все сессии школы → в админ-панели
                      </Link>
                    )}
                  </div>
                  <div className="text-xs text-slate-500">
                    Открытые сессии автоматически закрываются через 24 часа, а результаты сохраняются в архив
                  </div>
                </div>
                {currentTeacher && (
                  <div className="flex bg-slate-100 p-0.5 rounded-lg text-xs font-medium">
                    <button
                      type="button"
                      onClick={() => setSessionListFilter("all")}
                      className={`px-2.5 py-1 rounded-md transition ${
                        sessionListFilter === "all"
                          ? "bg-white shadow-xs text-slate-900"
                          : "text-slate-600"
                      }`}
                    >
                      Все ({sessions.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setSessionListFilter("active")}
                      className={`px-2.5 py-1 rounded-md transition ${
                        sessionListFilter === "active"
                          ? "bg-white shadow-xs text-emerald-700"
                          : "text-slate-600"
                      }`}
                    >
                      Открытые ({sessions.filter((s) => s.status === "ACTIVE").length})
                    </button>
                  </div>
                )}
              </div>
              {!currentTeacher ? (
                <div className="p-6 text-center text-sm text-slate-500">
                  Войдите в свой профиль учителя выше, чтобы видеть только свои запущенные опросы.
                </div>
              ) : sessions.filter((s) =>
                  sessionListFilter === "active" ? s.status === "ACTIVE" : true
                ).length === 0 ? (
                <div className="p-6 text-center text-sm text-slate-500">
                  {sessionListFilter === "active"
                    ? "У вас сейчас нет открытых сессий."
                    : "У вас пока нет проведённых опросов."}
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {sessions
                    .filter((s) =>
                      sessionListFilter === "active" ? s.status === "ACTIVE" : true
                    )
                    .map((s) => {
                      const isActive = s.status === "ACTIVE";
                      const canManage =
                        Boolean(currentTeacher) &&
                        (isAdmin || s.teacherId === currentTeacher?.id);
                      return (
                        <div
                          key={s.id}
                          className="p-4 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50"
                        >
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-100">
                                {s.code}
                              </span>
                              {isActive ? (
                                <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-semibold">
                                  Открыта • {formatRemainingShort(s.remainingMs)}
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px] font-semibold">
                                  Завершена
                                </span>
                              )}
                              <span className="font-semibold text-slate-900">
                                {s.class.name} — {s.quiz.title}
                              </span>
                            </div>
                            <div className="text-xs text-slate-500 mt-0.5">
                              Ответов в базе: {s._count.responses}
                              {s.teacher ? ` • ${s.teacher.fullName}` : ""}
                            </div>
                          </div>
                          <div className="flex flex-wrap gap-2 text-xs font-medium">
                            {isActive && (
                              <>
                                <Link
                                  href={`/board/${s.code}`}
                                  className="px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-100"
                                >
                                  Доска
                                </Link>
                                <Link
                                  href={`/scan/${s.code}`}
                                  className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700"
                                >
                                  Сканер
                                </Link>
                              </>
                            )}
                            <Link
                              href={`/report/${s.code}`}
                              className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
                            >
                              Отчёт
                            </Link>
                            {isActive && canManage && (
                              <button
                                type="button"
                                onClick={() => handleCloseSession(s.code)}
                                className="px-3 py-1.5 rounded-lg bg-amber-50 text-amber-800 hover:bg-amber-100"
                              >
                                Завершить
                              </button>
                            )}
                            {canManage && (
                              <button
                                type="button"
                                onClick={() => handleDeleteSession(s.code)}
                                className="px-3 py-1.5 rounded-lg bg-rose-50 text-rose-600 hover:bg-rose-100"
                              >
                                Удалить
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}
            </section>
          </div>
        )}

        {tab === "quiz" && (
          <form onSubmit={handleSaveQuiz} className="space-y-6">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
              <h2 className="font-semibold text-lg">Новый тест</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <label className="text-sm">
                  <span className="block text-slate-600 mb-1">Название темы</span>
                  <input
                    required
                    value={quizTitle}
                    onChange={(e) => setQuizTitle(e.target.value)}
                    placeholder="Например: Закон Ома (экспресс)"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </label>
                <label className="text-sm">
                  <span className="block text-slate-600 mb-1">Предмет</span>
                  <input
                    value={quizSubject}
                    onChange={(e) => setQuizSubject(e.target.value)}
                    placeholder={currentTeacher?.subject || "Физика"}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </label>
              </div>
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={quizShared}
                  onChange={(e) => setQuizShared(e.target.checked)}
                  className="rounded text-indigo-600"
                />
                <span>Сделать тест общим для других учителей школы</span>
              </label>
            </div>

            <div className="bg-indigo-50/70 rounded-2xl border border-indigo-200 p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-semibold text-indigo-950">
                    Умная вставка из Word / Telegram / ChatGPT / Excel
                  </h3>
                  <p className="text-xs text-indigo-700">
                    Просто вставьте текст (Ctrl+V) — вопросы подставятся автоматически. Понимает{" "}
                    <code>A-D</code>, <code>А-Г</code>, <code>1-4</code>, списки, таблицы,{" "}
                    <code>*</code>/<code>+</code>/<code>✅</code>, <code>Ответ: Б</code>, ключи в
                    конце и <strong>жирный/выделение из Word</strong>.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {bulkText && (
                    <button
                      type="button"
                      onClick={() => {
                        setBulkText("");
                        setBulkHtml("");
                        setParseWarnings([]);
                      }}
                      className="px-3 py-1.5 rounded-xl border border-indigo-200 bg-white text-indigo-700 text-xs font-medium hover:bg-indigo-50"
                    >
                      Очистить
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleParseBulk}
                    className="px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
                  >
                    Распознать текст
                  </button>
                </div>
              </div>
              <textarea
                rows={5}
                value={bulkText}
                onPaste={handleBulkPaste}
                onChange={(e) => {
                  const val = e.target.value;
                  setBulkText(val);
                  if (!val.trim()) {
                    setBulkHtml("");
                    setParseWarnings([]);
                  }
                }}
                placeholder={`Вставьте тест в любом формате, например:\n1. Чему равна сила тока при напряжении 12В и сопротивлении 4 Ом?\nA) 3 А *\nB) 48 А\nC) 8 А\nD) 16 А`}
                className="w-full rounded-xl border border-indigo-200 bg-white p-3 text-sm font-mono"
              />
              {parseWarnings.length > 0 && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 space-y-1">
                  <div className="font-semibold">Обратите внимание:</div>
                  {parseWarnings.slice(0, 5).map((w, i) => (
                    <div key={i}>• {w}</div>
                  ))}
                  {parseWarnings.length > 5 && (
                    <div>• …и ещё {parseWarnings.length - 5} предупреждений</div>
                  )}
                </div>
              )}
            </div>

            <div className="space-y-4">
              {questions.map((q, idx) => (
                <div
                  key={idx}
                  className={`rounded-2xl border p-5 shadow-sm space-y-3 ${
                    q.needsCorrectReview
                      ? "bg-amber-50/30 border-amber-300"
                      : "bg-white border-slate-200"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm text-indigo-600">
                        Вопрос #{idx + 1}
                      </span>
                      {q.needsCorrectReview && (
                        <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 text-xs font-medium">
                          Выберите правильный ответ
                        </span>
                      )}
                    </div>
                    {questions.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setQuestions(questions.filter((_, i) => i !== idx))}
                        className="text-xs text-rose-600 hover:underline"
                      >
                        Удалить
                      </button>
                    )}
                  </div>
                  <input
                    required
                    value={q.text}
                    onChange={(e) => {
                      const next = [...questions];
                      next[idx] = { ...q, text: e.target.value };
                      setQuestions(next);
                    }}
                    placeholder="Текст вопроса"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {(["A", "B", "C", "D"] as const).map((letter) => {
                      const field = `option${letter}` as
                        | "optionA"
                        | "optionB"
                        | "optionC"
                        | "optionD";
                      const isEmpty = !q[field].trim();
                      return (
                        <div key={letter} className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              const next = [...questions];
                              next[idx] = {
                                ...q,
                                correctOption: letter,
                                needsCorrectReview: false,
                              };
                              setQuestions(next);
                            }}
                            title="Нажмите, чтобы отметить правильный ответ"
                            className={`w-9 h-9 rounded-lg font-bold text-sm shrink-0 transition ${
                              q.correctOption === letter
                                ? q.needsCorrectReview
                                  ? "bg-amber-500 text-white"
                                  : "bg-emerald-600 text-white"
                                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                            }`}
                          >
                            {letter}
                          </button>
                          <input
                            required
                            value={q[field]}
                            onChange={(e) => {
                              const next = [...questions];
                              next[idx] = { ...q, [field]: e.target.value };
                              setQuestions(next);
                            }}
                            placeholder={`Вариант ${letter}`}
                            className={`w-full rounded-lg border px-3 py-1.5 text-sm bg-white ${
                              isEmpty && q.text.trim()
                                ? "border-amber-300"
                                : "border-slate-300"
                            }`}
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setQuestions([...questions, emptyQuestion()])}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-sm font-medium"
              >
                + Добавить вопрос
              </button>
              <button
                type="submit"
                className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm"
              >
                Сохранить тест ({questions.length} вопр.)
              </button>
            </div>
          </form>
        )}

        {tab === "classes" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-6">
              {isAdmin ? (
                <>
                  <form
                    onSubmit={handleBulkImportClasses}
                    className="bg-indigo-50/70 rounded-2xl border border-indigo-200 p-5 space-y-3"
                  >
                    <h2 className="font-semibold text-indigo-950">
                      Массовый импорт всех классов из Excel
                    </h2>
                    <p className="text-xs text-indigo-700">
                      Скопируйте из Excel 2 столбца: <strong>Класс</strong> и <strong>ФИО</strong> (через Tab или точку с запятой) — все классы создадутся за один раз.
                    </p>
                    <textarea
                      required
                      rows={6}
                      value={bulkClassesText}
                      onChange={(e) => setBulkClassesText(e.target.value)}
                      placeholder={"2 А\tИванов Иван\n2 А\tСмирнова Алия\n2 Б\tКаримов Рустам"}
                      className="w-full rounded-xl border border-indigo-200 bg-white p-3 text-xs font-mono"
                    />
                    <button
                      type="submit"
                      className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm"
                    >
                      Импортировать все классы сразу
                    </button>
                  </form>

                  <form
                    onSubmit={handleCreateClass}
                    className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4"
                  >
                    <h2 className="font-semibold text-base">Добавить один класс</h2>
                    <input
                      required
                      value={newClassName}
                      onChange={(e) => setNewClassName(e.target.value)}
                      placeholder="Название класса (например: 7-Б)"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                    <textarea
                      required
                      rows={4}
                      value={newClassStudents}
                      onChange={(e) => setNewClassStudents(e.target.value)}
                      placeholder={"Иван Иванов\nАлия Смирнова"}
                      className="w-full rounded-xl border border-slate-300 p-3 text-sm"
                    />
                    <button
                      type="submit"
                      className="w-full py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-medium text-sm"
                    >
                      Создать класс
                    </button>
                  </form>
                </>
              ) : (
                <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm text-sm text-slate-600">
                  Добавлять новые классы и учеников может только <strong>администратор</strong>.
                </div>
              )}
            </div>

            <div className="space-y-2.5">
              {classes.map((c) => {
                const isOpen = expandedClassId === c.id;
                return (
                  <div key={c.id} className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setExpandedClassId(isOpen ? null : c.id)}
                        className="flex items-center gap-2.5 text-left font-bold text-base hover:text-indigo-600"
                      >
                        <span>{isOpen ? "▾" : "▸"}</span>
                        <span>{c.name}</span>
                        <span className="text-xs font-normal text-slate-500">
                          ({c.students.length} уч.)
                        </span>
                      </button>

                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => handleDeleteClass(c.id)}
                          className="text-xs text-rose-600 hover:underline font-medium"
                        >
                          Удалить
                        </button>
                      )}
                    </div>

                    {isOpen && (
                      <div className="grid grid-cols-2 gap-1.5 text-xs mt-3 pt-3 border-t border-slate-100">
                        {c.students.map((st) => (
                          <div
                            key={st.id}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-100"
                          >
                            <span className="font-mono font-bold text-indigo-600 mr-1.5">
                              #{st.markerId}
                            </span>
                            <span>{st.fullName}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
