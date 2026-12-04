"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { RotateCcw, UserX, Volume2, VolumeX } from "lucide-react";
import {
  isAudioUnlocked,
  playAllAnsweredChime,
  playScanBeep,
  readSoundEnabledPref,
  unlockScanAudio,
  writeSoundEnabledPref,
} from "@/lib/scanSound";

interface Student {
  id: string;
  fullName: string;
  markerId: number;
}

interface Question {
  id: string;
  order: number;
  text: string;
  optionA: string;
  optionB: string;
  optionC: string;
  optionD: string;
  correctOption: "A" | "B" | "C" | "D" | null;
}

interface SessionResponse {
  studentId: string;
  answer: string;
  isCorrect: boolean | null;
}

interface BoardData {
  code: string;
  status: "ACTIVE" | "FINISHED";
  currentQuestionIdx: number;
  revealAnswer: boolean;
  absentStudentIds?: string[];
  className: string;
  quizTitle: string;
  students: Student[];
  questions: Question[];
  responses: SessionResponse[];
}

function BoardContent() {
  const { code } = useParams<{ code: string }>();
  const [data, setData] = useState<BoardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [audioReady, setAudioReady] = useState<boolean>(false);
  const [updatingAbsentId, setUpdatingAbsentId] = useState<string | null>(null);
  const [bulkUpdatingAbsent, setBulkUpdatingAbsent] = useState<boolean>(false);

  const soundEnabledRef = useRef<boolean>(true);
  const initializedRef = useRef<boolean>(false);
  const prevQuestionIdxRef = useRef<number | null>(null);
  const seenStudentIdsRef = useRef<Set<string>>(new Set());
  const attendanceMutatingRef = useRef<number>(0);

  useEffect(() => {
    const saved = readSoundEnabledPref(true);
    setSoundEnabled(saved);
    soundEnabledRef.current = saved;
    setAudioReady(isAudioUnlocked());

    const handleFirstGesture = async () => {
      if (!soundEnabledRef.current) return;
      const ok = await unlockScanAudio();
      if (ok) setAudioReady(true);
    };
    window.addEventListener("pointerdown", handleFirstGesture, { passive: true });
    window.addEventListener("keydown", handleFirstGesture, { passive: true });
    return () => {
      window.removeEventListener("pointerdown", handleFirstGesture);
      window.removeEventListener("keydown", handleFirstGesture);
    };
  }, []);

  const handleToggleSound = async () => {
    if (soundEnabled && !audioReady) {
      const ok = await unlockScanAudio();
      setAudioReady(ok);
      if (ok) playScanBeep();
      return;
    }
    const next = !soundEnabled;
    setSoundEnabled(next);
    soundEnabledRef.current = next;
    writeSoundEnabledPref(next);
    if (next) {
      const ok = await unlockScanAudio();
      setAudioReady(ok);
      if (ok) playScanBeep();
    }
  };

  useEffect(() => {
    if (!code) return;
    let active = true;

    async function fetchBoard() {
      try {
        const res = await fetch(`/api/sessions/${code}`, { cache: "no-store" });
        if (!res.ok) throw new Error("Сессия не найдена");
        const json: BoardData = await res.json();
        if (active) {
          if (!initializedRef.current || prevQuestionIdxRef.current !== json.currentQuestionIdx) {
            initializedRef.current = true;
            prevQuestionIdxRef.current = json.currentQuestionIdx;
            seenStudentIdsRef.current = new Set(json.responses.map((r) => r.studentId));
          } else {
            // If responses were reset (count dropped), sync the seen set silently
            const currentIds = new Set(json.responses.map((r) => r.studentId));
            let newlyScanned = 0;
            currentIds.forEach((id) => {
              if (!seenStudentIdsRef.current.has(id)) {
                newlyScanned += 1;
              }
            });
            seenStudentIdsRef.current = currentIds;

            if (newlyScanned > 0 && soundEnabledRef.current) {
              const absentSet = new Set(json.absentStudentIds ?? []);
              const presentTotal = json.students.filter(
                (st) => currentIds.has(st.id) || !absentSet.has(st.id)
              ).length;
              const played =
                presentTotal > 0 && currentIds.size >= presentTotal
                  ? playAllAnsweredChime()
                  : playScanBeep();
              if (played) setAudioReady(true);
            }
          }

          if (attendanceMutatingRef.current === 0) {
            setData(json);
          }
          setError(null);
        }
      } catch (err) {
        if (active) setError((err as Error).message);
      }
    }

    fetchBoard();
    const timer = setInterval(fetchBoard, 1000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [code]);

  if (error) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <h1 className="text-2xl font-bold text-rose-400">Ошибка: {error}</h1>
          <p className="text-slate-400">Проверьте код сессии в адресе.</p>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-300 flex items-center justify-center">
        Загрузка доски...
      </div>
    );
  }

  const question = data.questions[data.currentQuestionIdx];
  const responseMap = new Map(data.responses.map((r) => [r.studentId, r]));
  const absentSet = new Set(data.absentStudentIds ?? []);
  const presentStudents = data.students.filter(
    (st) => responseMap.has(st.id) || !absentSet.has(st.id)
  );
  const absentStudents = data.students.filter(
    (st) => !responseMap.has(st.id) && absentSet.has(st.id)
  );
  const unansweredPresentStudents = presentStudents.filter((st) => !responseMap.has(st.id));
  const orderedStudents = [...presentStudents, ...absentStudents];

  async function toggleAbsent(studentId: string) {
    if (!code || data?.status === "FINISHED") return;
    setUpdatingAbsentId(studentId);
    attendanceMutatingRef.current += 1;

    setData((prev) => {
      if (!prev) return prev;
      const cur = new Set(prev.absentStudentIds ?? []);
      if (cur.has(studentId)) cur.delete(studentId);
      else cur.add(studentId);
      return { ...prev, absentStudentIds: Array.from(cur) };
    });

    try {
      await fetch(`/api/sessions/${code}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ toggleAbsentStudentId: studentId }),
      });
    } finally {
      attendanceMutatingRef.current = Math.max(0, attendanceMutatingRef.current - 1);
      setUpdatingAbsentId(null);
    }
  }

  async function markRemainingAbsent() {
    if (!code || data?.status === "FINISHED" || unansweredPresentStudents.length === 0) return;
    if (
      !window.confirm(
        `Отметить всех оставшихся неответивших (${unansweredPresentStudents.length} уч.) как отсутствующих?`
      )
    ) {
      return;
    }

    const idsToMark = unansweredPresentStudents.map((s) => s.id);
    setBulkUpdatingAbsent(true);
    attendanceMutatingRef.current += 1;

    setData((prev) => {
      if (!prev) return prev;
      const cur = new Set(prev.absentStudentIds ?? []);
      idsToMark.forEach((id) => cur.add(id));
      return { ...prev, absentStudentIds: Array.from(cur) };
    });

    try {
      await fetch(`/api/sessions/${code}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markAbsentStudentIds: idsToMark }),
      });
    } finally {
      attendanceMutatingRef.current = Math.max(0, attendanceMutatingRef.current - 1);
      setBulkUpdatingAbsent(false);
    }
  }

  const options: Array<{ key: "A" | "B" | "C" | "D"; text: string }> = question
    ? [
        { key: "A", text: question.optionA },
        { key: "B", text: question.optionB },
        { key: "C", text: question.optionC },
        { key: "D", text: question.optionD },
      ]
    : [];

  return (
    <div className="min-h-screen bg-slate-950 text-white p-6 md:p-10 flex flex-col justify-between">
      <div>
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4 mb-8">
          <div>
            <div className="text-sm text-indigo-400 font-semibold uppercase tracking-wider">
              Класс {data.className} • Код: {data.code}
            </div>
            <h1 className="text-xl md:text-2xl font-bold text-slate-100">{data.quizTitle}</h1>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {data.status === "FINISHED" && (
              <span className="px-3 py-1.5 rounded-xl bg-amber-500/20 border border-amber-500/50 text-amber-300 text-xs font-bold uppercase">
                Сессия завершена
              </span>
            )}
            <button
              type="button"
              onClick={handleToggleSound}
              title={
                !soundEnabled
                  ? "Включить звук ответов"
                  : !audioReady
                  ? "Нажмите, чтобы активировать звук в браузере"
                  : "Выключить звук ответов"
              }
              className={`px-3.5 py-2 rounded-xl border text-sm font-medium inline-flex items-center gap-1.5 transition ${
                !soundEnabled
                  ? "border-slate-700 bg-slate-900 text-slate-400 hover:bg-slate-800"
                  : audioReady
                  ? "border-emerald-700/70 bg-emerald-950/60 text-emerald-300 hover:bg-emerald-900/60"
                  : "border-amber-600/70 bg-amber-950/60 text-amber-200 hover:bg-amber-900/60"
              }`}
            >
              {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              <span>
                {!soundEnabled ? "Без звука" : audioReady ? "Звук вкл" : "Включить звук"}
              </span>
            </button>
            <Link
                          href="/"
                          className="px-4 py-2 rounded-xl border border-slate-700 bg-slate-900 hover:bg-slate-800 text-sm font-medium transition"
                        >
                          ← Главная
                        </Link>
            <div className="px-4 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm">
              Вопрос{" "}
              <span className="font-bold text-indigo-400">
                {data.currentQuestionIdx + 1}
              </span>{" "}
              из {data.questions.length}
            </div>
            <div className="px-4 py-2 rounded-xl bg-emerald-950/60 border border-emerald-800/60 text-sm text-emerald-300 flex items-center gap-2">
              <span>
                Ответило: <span className="font-bold">{data.responses.length}</span> /{" "}
                {presentStudents.length}
              </span>
              {absentStudents.length > 0 && (
                <span className="text-xs px-2 py-0.5 rounded-md bg-slate-800/90 text-slate-300 border border-slate-700">
                  н/б: {absentStudents.length}
                </span>
              )}
            </div>
            <Link
              href={`/report/${data.code}`}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-sm font-medium transition"
            >
              Отчёт
            </Link>
          </div>
        </header>

        {question ? (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            <div className="lg:col-span-2 space-y-6">
              <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 md:p-8">
                <h2 className="text-2xl md:text-4xl font-semibold leading-snug text-white">
                  {question.text}
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {options.map((opt) => {
                  const isCorrect =
                    data.revealAnswer && question.correctOption === opt.key;
                  const isDimmed =
                    data.revealAnswer && question.correctOption !== opt.key;

                  return (
                    <div
                      key={opt.key}
                      className={`rounded-2xl p-5 border-2 transition flex items-center gap-4 ${
                        isCorrect
                          ? "bg-emerald-950/70 border-emerald-500 text-white"
                          : isDimmed
                          ? "bg-slate-900/40 border-slate-800 text-slate-500"
                          : "bg-slate-900 border-slate-800 text-slate-100"
                      }`}
                    >
                      <span
                        className={`w-11 h-11 rounded-xl flex items-center justify-center font-bold text-xl shrink-0 ${
                          isCorrect
                            ? "bg-emerald-500 text-slate-950"
                            : "bg-slate-800 text-indigo-300"
                        }`}
                      >
                        {opt.key}
                      </span>
                      <span className="text-lg md:text-xl font-medium">{opt.text}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 flex flex-col">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-400">
                    Статус класса
                  </h3>
                  {absentStudents.length > 0 && (
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-800 text-slate-400">
                      Нет: {absentStudents.length}
                    </span>
                  )}
                </div>
                {data.status === "ACTIVE" &&
                  data.responses.length > 0 &&
                  unansweredPresentStudents.length > 0 && (
                    <button
                      type="button"
                      disabled={bulkUpdatingAbsent}
                      onClick={markRemainingAbsent}
                      title="Отметить всех ещё не ответивших учеников как отсутствующих на уроке"
                      className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition disabled:opacity-50"
                    >
                      Остальные отсутствуют ({unansweredPresentStudents.length})
                    </button>
                  )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2.5">
                {orderedStudents.map((st) => {
                  const resp = responseMap.get(st.id);
                  const isAbsent = !resp && absentSet.has(st.id);
                  let cardStyle = "bg-slate-950/60 border-slate-800 text-slate-400";
                  let badgeText = "Ожидание";

                  if (resp) {
                    if (data.revealAnswer) {
                      cardStyle = resp.isCorrect
                        ? "bg-emerald-950/60 border-emerald-600 text-emerald-200"
                        : "bg-rose-950/60 border-rose-600 text-rose-200";
                      badgeText = resp.answer;
                    } else {
                      cardStyle = "bg-indigo-950/70 border-indigo-500 text-indigo-100";
                      badgeText = "Принят";
                    }
                  } else if (isAbsent) {
                    cardStyle =
                      "bg-slate-950/30 border-slate-800/70 border-dashed text-slate-500 opacity-70";
                    badgeText = "Отсутствует";
                  }

                  return (
                    <div
                      key={st.id}
                      className={`px-3.5 py-2.5 rounded-xl border flex items-center justify-between gap-2 transition ${cardStyle}`}
                    >
                      <div className="flex items-center gap-2.5 truncate min-w-0">
                        <span className="text-xs font-mono opacity-60 shrink-0">#{st.markerId}</span>
                        <span
                          className={`font-medium truncate ${isAbsent ? "line-through" : ""}`}
                        >
                          {st.fullName}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-black/30">
                          {badgeText}
                        </span>
                        {data.status === "ACTIVE" && !resp && (
                          <button
                            type="button"
                            disabled={updatingAbsentId === st.id}
                            onClick={() => toggleAbsent(st.id)}
                            title={
                              isAbsent
                                ? "Вернуть ученика в присутствующие"
                                : "Отметить отсутствующим на уроке"
                            }
                            className={`px-2 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 transition disabled:opacity-50 ${
                              isAbsent
                                ? "bg-slate-800 hover:bg-slate-700 text-slate-200"
                                : "bg-slate-800/80 hover:bg-amber-600/80 text-slate-300 hover:text-white"
                            }`}
                          >
                            {isAbsent ? (
                              <>
                                <RotateCcw className="w-3 h-3" />
                                <span>Вернуть</span>
                              </>
                            ) : (
                              <>
                                <UserX className="w-3 h-3" />
                                <span>Нет</span>
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          <div className="text-center py-20 text-slate-400">Вопросы не найдены</div>
        )}
      </div>
    </div>
  );
}

export default function BoardPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-950 text-slate-300 flex items-center justify-center">
          Загрузка доски...
        </div>
      }
    >
      <BoardContent />
    </Suspense>
  );
}
