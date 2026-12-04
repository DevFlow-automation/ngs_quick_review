"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import Script from "next/script";
import Link from "next/link";
import { CheckCircle2, RotateCcw, Users, UserX, Volume2, VolumeX } from "lucide-react";
import {
  playAllAnsweredChime,
  playScanBeep,
  readSoundEnabledPref,
  unlockScanAudio,
  writeSoundEnabledPref,
} from "@/lib/scanSound";
import {
  computeClassScanProgress,
  filterScanStudents,
  type ScanAnswerLetter,
  type StudentFilter,
} from "@/lib/scanProgress";

declare global {
  interface Window {
    AR?: {
      Detector: new (opts?: { dictionaryName?: string; maxHammingDistance?: number }) => {
        detect: (imageData: ImageData) => Array<{
          id: number;
          corners: Array<{ x: number; y: number }>;
        }>;
      };
      Dictionary?: new (name: string) => {
        codeList: string[];
        generateSVG: (id: number) => string;
      };
    };
  }
}

interface Student {
  id: string;
  fullName: string;
  markerId: number;
}

interface Question {
  id: string;
  order: number;
  text: string;
  correctOption: "A" | "B" | "C" | "D" | null;
}

interface TeacherSession {
  code: string;
  status: "ACTIVE" | "FINISHED";
  expiresAt?: string;
  currentQuestionIdx: number;
  revealAnswer: boolean;
  absentStudentIds?: string[];
  className: string;
  students: Student[];
  questions: Question[];
  responses: Array<{ studentId: string; answer: string; isCorrect: boolean | null }>;
}

type AnswerLetter = ScanAnswerLetter;

function getAnswerFromCorners(corners: Array<{ x: number; y: number }>): AnswerLetter | null {
  const dx = corners[1].x - corners[0].x;
  const dy = corners[1].y - corners[0].y;
  let deg = Math.atan2(dy, dx) * (180 / Math.PI);
  if (deg < 0) deg += 360;

  const deadZone = 12;
  if (
    Math.abs(deg - 45) < deadZone ||
    Math.abs(deg - 135) < deadZone ||
    Math.abs(deg - 225) < deadZone ||
    Math.abs(deg - 315) < deadZone
  ) {
    return null;
  }

  if (deg >= 315 || deg < 45) return "A";
  if (deg >= 45 && deg < 135) return "D";
  if (deg >= 135 && deg < 225) return "C";
  return "B";
}

function ScanContent() {
  const { code } = useParams<{ code: string }>();
  const [session, setSession] = useState<TeacherSession | null>(null);
  const [arReady, setArReady] = useState(false);
  const [cvReady, setCvReady] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string>("");
  const [localScans, setLocalScans] = useState<Record<number, AnswerLetter>>({});
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [studentFilter, setStudentFilter] = useState<StudentFilter>("all");
  const [updatingAbsentId, setUpdatingAbsentId] = useState<string | null>(null);
  const [bulkUpdatingAbsent, setBulkUpdatingAbsent] = useState<boolean>(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const stabilityRef = useRef(new Map<number, AnswerLetter[]>());
  const lockedRef = useRef(new Map<number, AnswerLetter>());
  const pendingBatchRef = useRef(new Map<number, AnswerLetter>());
  const inFlightBatchRef = useRef(new Map<number, AnswerLetter>());
  const syncVersionRef = useRef<number>(0);
  const sessionMetaRef = useRef<{
    questionIdx: number | null;
    status: "ACTIVE" | "FINISHED" | null;
  }>({ questionIdx: null, status: null });
  const soundEnabledRef = useRef<boolean>(true);
  const presentStudentsCountRef = useRef<number>(0);
  const absentIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const saved = readSoundEnabledPref(true);
    setSoundEnabled(saved);
    soundEnabledRef.current = saved;
  }, []);

  useEffect(() => {
    const absentSet = new Set(session?.absentStudentIds ?? []);
    absentIdsRef.current = absentSet;
    const allStudents = session?.students ?? [];
    presentStudentsCountRef.current = allStudents.filter(
      (s) => Boolean(localScans[s.markerId]) || !absentSet.has(s.id)
    ).length;
  }, [session?.students, session?.absentStudentIds, localScans]);

  const toggleSound = async () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    soundEnabledRef.current = next;
    writeSoundEnabledPref(next);
    if (next) {
      await unlockScanAudio();
      playScanBeep();
    }
  };

  const stopCamera = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  const loadSession = useCallback(
    async (mode: "replace" | "sync" = "replace") => {
      if (!code) return;
      const startVersion = syncVersionRef.current;
      let res: Response;
      try {
        res = await fetch(`/api/sessions/${code}?role=teacher`, { cache: "no-store" });
      } catch {
        return;
      }
      if (!res.ok) return;
      const data: TeacherSession = await res.json();

      if (mode === "sync" && startVersion !== syncVersionRef.current) {
        return;
      }

      const prevMeta = sessionMetaRef.current;
      const questionOrStatusChanged =
        prevMeta.questionIdx !== data.currentQuestionIdx || prevMeta.status !== data.status;

      sessionMetaRef.current = {
        questionIdx: data.currentQuestionIdx,
        status: data.status,
      };

      if (data.status === "FINISHED") {
        stopCamera();
      }

      const studentById = new Map(data.students.map((s) => [s.id, s]));
      const validMarkerIds = new Set(data.students.map((s) => s.markerId));
      const restored: Record<number, AnswerLetter> = {};

      data.responses.forEach((r) => {
        const st = studentById.get(r.studentId);
        if (st && (r.answer === "A" || r.answer === "B" || r.answer === "C" || r.answer === "D")) {
          restored[st.markerId] = r.answer;
        }
      });

      if (mode === "sync" && !questionOrStatusChanged) {
        inFlightBatchRef.current.forEach((ans, markerId) => {
          if (validMarkerIds.has(markerId)) restored[markerId] = ans;
        });
        pendingBatchRef.current.forEach((ans, markerId) => {
          if (validMarkerIds.has(markerId)) restored[markerId] = ans;
        });
      } else {
        stabilityRef.current.clear();
      }

      lockedRef.current.clear();
      Object.entries(restored).forEach(([markerId, ans]) => {
        lockedRef.current.set(Number(markerId), ans);
      });

      setSession(data);
      setLocalScans(restored);
    },
    [code, stopCamera]
  );

  useEffect(() => {
    void loadSession("replace");
  }, [loadSession]);

  useEffect(() => {
    if (!code) return;
    const timer = setInterval(() => {
      if (sessionMetaRef.current.status === "FINISHED") return;
      void loadSession("sync");
    }, 2500);
    return () => clearInterval(timer);
  }, [code, loadSession]);

  useEffect(() => {
    if (window.AR) {
      setCvReady(true);
      setArReady(true);
      return;
    }
    const check = setInterval(() => {
      if (window.AR) {
        setCvReady(true);
        setArReady(true);
        clearInterval(check);
      }
    }, 200);
    return () => clearInterval(check);
  }, []);

  const currentQuestion = session?.questions[session.currentQuestionIdx] ?? null;
  const currentQuestionId = currentQuestion?.id ?? null;

  useEffect(() => {
    if (!code || !currentQuestionId) return;
    const timer = setInterval(async () => {
      if (pendingBatchRef.current.size === 0) return;
      const scans = Array.from(pendingBatchRef.current.entries()).map(([markerId, answer]) => ({
        markerId,
        answer,
      }));
      pendingBatchRef.current.clear();
      scans.forEach((s) => inFlightBatchRef.current.set(s.markerId, s.answer));

      try {
        const res = await fetch(`/api/sessions/${code}/scan`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ questionId: currentQuestionId, scans }),
        });
        scans.forEach((s) => inFlightBatchRef.current.delete(s.markerId));
        if (res.status === 409) {
          stopCamera();
          setStatusMsg("Сессия завершена — сканирование остановлено.");
          await loadSession("replace");
        }
      } catch {
        scans.forEach((s) => {
          inFlightBatchRef.current.delete(s.markerId);
          pendingBatchRef.current.set(s.markerId, s.answer);
        });
      }
    }, 500);

    return () => clearInterval(timer);
  }, [code, currentQuestionId, loadSession, stopCamera]);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  const startCamera = async () => {
    if (isStarting) return;
    if (!window.AR) {
      setStatusMsg("Детектор ещё загружается...");
      return;
    }

    setIsStarting(true);
    stopCamera();
    setStatusMsg("");
    if (soundEnabledRef.current) {
      void unlockScanAudio();
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) return;

      video.srcObject = stream;
      await video.play();
      setCameraActive(true);

      const detector = new window.AR.Detector({
        dictionaryName: "ARUCO_MIP_36h12",
        maxHammingDistance: 4,
      });

      const studentByMarker = new Map(
        (session?.students ?? []).map((s) => [s.markerId, s])
      );

      const tick = () => {
        if (!streamRef.current || !canvasRef.current || !videoRef.current) return;
        const vid = videoRef.current;
        const cvs = canvasRef.current;
        const ctx = cvs.getContext("2d", { willReadFrequently: true });
        if (!ctx) return;

        if (vid.readyState >= vid.HAVE_ENOUGH_DATA && vid.videoWidth > 0) {
          if (cvs.width !== vid.videoWidth || cvs.height !== vid.videoHeight) {
            cvs.width = vid.videoWidth;
            cvs.height = vid.videoHeight;
          }
          ctx.drawImage(vid, 0, 0, cvs.width, cvs.height);
          const imgData = ctx.getImageData(0, 0, cvs.width, cvs.height);
          const markers = detector.detect(imgData);

          markers.forEach((m) => {
            const answer = getAnswerFromCorners(m.corners);
            const student = studentByMarker.get(m.id);

            ctx.lineWidth = 3;
            ctx.strokeStyle = answer ? "#10b981" : "#f59e0b";
            ctx.beginPath();
            m.corners.forEach((c, i) => (i === 0 ? ctx.moveTo(c.x, c.y) : ctx.lineTo(c.x, c.y)));
            ctx.closePath();
            ctx.stroke();

            const cx = m.corners.reduce((s, c) => s + c.x, 0) / 4;
            const cy = m.corners.reduce((s, c) => s + c.y, 0) / 4;
            const label = student
              ? `#${m.id} ${student.fullName.split(" ")[0]} • ${answer || "?"}`
              : `#${m.id} • ${answer || "?"}`;

            ctx.font = "bold 14px sans-serif";
            const w = ctx.measureText(label).width;
            ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
            ctx.fillRect(cx - w / 2 - 8, cy - 13, w + 16, 24);
            ctx.fillStyle = "#fff";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(label, cx, cy - 1);

            if (!answer || !student || lockedRef.current.has(m.id)) return;

            const win = stabilityRef.current.get(m.id) || [];
            win.push(answer);
            if (win.length > 4) win.shift();
            stabilityRef.current.set(m.id, win);

            if (win.length === 4 && win.every((a) => a === answer)) {
              syncVersionRef.current += 1;
              lockedRef.current.set(m.id, answer);
              pendingBatchRef.current.set(m.id, answer);
              setLocalScans((prev) => ({ ...prev, [m.id]: answer }));

              // Если ученик был отмечен отсутствующим — сразу возвращаем его в присутствующие
              if (absentIdsRef.current.has(student.id)) {
                absentIdsRef.current.delete(student.id);
                presentStudentsCountRef.current += 1;
                setSession((prev) =>
                  prev
                    ? {
                        ...prev,
                        absentStudentIds: (prev.absentStudentIds ?? []).filter(
                          (id) => id !== student.id
                        ),
                      }
                    : prev
                );
              }

              if (soundEnabledRef.current) {
                const total = presentStudentsCountRef.current;
                const scannedClassCount = Array.from(lockedRef.current.keys()).filter((id) =>
                  studentByMarker.has(id)
                ).length;
                if (total > 0 && scannedClassCount >= total) {
                  playAllAnsweredChime({ vibrate: true });
                } else {
                  playScanBeep({ vibrate: true });
                }
              }
            }
          });
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      tick();
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        setStatusMsg(`Ошибка камеры: ${(err as Error).message}`);
      }
    } finally {
      setIsStarting(false);
    }
  };

  async function updateSession(payload: {
    currentQuestionIdx?: number;
    revealAnswer?: boolean;
    reset?: boolean;
    resetQuestionId?: string;
    status?: "ACTIVE" | "FINISHED";
  }) {
    if (!code) return;
    syncVersionRef.current += 1;
    stopCamera();
    pendingBatchRef.current.clear();
    inFlightBatchRef.current.clear();
    await fetch(`/api/sessions/${code}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    await loadSession("replace");
  }

  async function toggleAbsent(studentId: string) {
    if (!code || isFinished) return;
    syncVersionRef.current += 1;
    setUpdatingAbsentId(studentId);
    setSession((prev) => {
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
      setUpdatingAbsentId(null);
    }
  }

  async function markRemainingAbsent() {
    if (!code || isFinished || progress.unansweredStudents.length === 0) return;
    if (
      !window.confirm(
        `Отметить всех оставшихся (${progress.unansweredStudents.length} уч.) отсутствующими?`
      )
    ) {
      return;
    }

    const idsToMark = progress.unansweredStudents.map((s) => s.id);
    syncVersionRef.current += 1;
    setBulkUpdatingAbsent(true);
    setSession((prev) => {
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
      setBulkUpdatingAbsent(false);
    }
  }

  const isFinished = session?.status === "FINISHED";
  const students = session?.students ?? [];
  const absentStudentIds = session?.absentStudentIds ?? [];
  const absentSet = new Set(absentStudentIds);
  const progress = computeClassScanProgress(students, localScans, absentStudentIds);
  const filteredStudents = filterScanStudents(
    students,
    localScans,
    studentFilter,
    absentStudentIds
  );

  return (
    <div className="min-h-screen bg-slate-950 text-white p-4 max-w-2xl mx-auto space-y-4">
      <Script
        src="https://cdn.jsdelivr.net/npm/js-aruco2@2.0.0/src/cv.js"
        strategy="afterInteractive"
        onReady={() => setCvReady(true)}
      />
      {cvReady && (
        <Script
          src="https://cdn.jsdelivr.net/npm/js-aruco2@2.0.0/src/aruco.js"
          strategy="afterInteractive"
          onReady={() => setArReady(true)}
        />
      )}

      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
        <div>
          <div className="text-xs text-indigo-400 font-semibold">
            Сканер учителя • {session?.className ?? "..."} ({code})
          </div>
          <div className="text-sm font-medium text-slate-200">
            {currentQuestion
              ? `Вопрос ${session!.currentQuestionIdx + 1}/${session!.questions.length}`
              : "Загрузка..."}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={toggleSound}
            title={soundEnabled ? "Выключить звук сканирования" : "Включить звук сканирования"}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition ${
              soundEnabled
                ? "bg-emerald-900/50 border border-emerald-700/60 text-emerald-200 hover:bg-emerald-800/60"
                : "bg-slate-800 border border-slate-700 text-slate-400 hover:bg-slate-700"
            }`}
          >
            {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            <span>{soundEnabled ? "Звук" : "Без звука"}</span>
          </button>
          {!isFinished && (
            <>
              <button
                type="button"
                disabled={!currentQuestion}
                onClick={() =>
                  currentQuestion && updateSession({ resetQuestionId: currentQuestion.id })
                }
                className="px-3 py-1.5 rounded-lg bg-rose-900/60 hover:bg-rose-800 text-rose-200 text-xs font-medium disabled:opacity-40"
              >
                Сбросить вопрос
              </button>
              <button
                type="button"
                onClick={() => {
                  if (window.confirm("Завершить сессию и сохранить результаты в архив?")) {
                    updateSession({ status: "FINISHED" });
                  }
                }}
                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold"
              >
                Завершить
              </button>
            </>
          )}
          <Link
            href={`/report/${code}`}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium"
          >
            Отчёт
          </Link>
        </div>
      </header>

      {session && (
        <div
          className={`rounded-2xl border p-3.5 space-y-2 transition ${
            progress.allAnswered
              ? "bg-emerald-950/50 border-emerald-700/70"
              : "bg-slate-900 border-slate-800"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-medium">
              {progress.allAnswered ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <Users className="w-4 h-4 text-indigo-400 shrink-0" />
              )}
              <span className="text-slate-300">Ответило:</span>
              <span
                className={`text-base font-bold tabular-nums ${
                  progress.allAnswered ? "text-emerald-300" : "text-white"
                }`}
              >
                {progress.answeredCount} / {progress.totalCount}
              </span>
              {progress.absentCount > 0 && (
                <span className="text-[11px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-400">
                  н/б: {progress.absentCount}
                </span>
              )}
            </div>
            <span
              className={`text-xs font-semibold px-2.5 py-1 rounded-lg ${
                progress.allAnswered
                  ? "bg-emerald-500/20 text-emerald-300"
                  : "bg-slate-800 text-slate-300"
              }`}
            >
              {progress.allAnswered
                ? "Все ответили"
                : `Осталось: ${progress.unansweredCount}`}
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                progress.allAnswered ? "bg-emerald-500" : "bg-indigo-500"
              }`}
              style={{ width: `${progress.progressPercent}%` }}
            />
          </div>
        </div>
      )}

      {isFinished && (
        <div className="rounded-2xl bg-amber-950/60 border border-amber-700/70 p-4 text-sm text-amber-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="font-bold">Сессия завершена</div>
            <div className="text-xs text-amber-200/80">
              Сканирование закрыто. Все результаты сохранены в архив.
            </div>
          </div>
          <Link
            href={`/report/${code}`}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
          >
            Открыть отчёт
          </Link>
        </div>
      )}

      {currentQuestion && !isFinished && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 space-y-3">
          <p className="text-sm text-slate-200 font-medium">{currentQuestion.text}</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={session!.currentQuestionIdx === 0}
              onClick={() => updateSession({ currentQuestionIdx: session!.currentQuestionIdx - 1 })}
              className="px-3 py-1.5 rounded-lg bg-slate-800 text-xs font-medium disabled:opacity-40"
            >
              ← Назад
            </button>
            <button
              type="button"
              onClick={() => updateSession({ revealAnswer: !session!.revealAnswer })}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
                session!.revealAnswer ? "bg-emerald-600" : "bg-amber-600"
              }`}
            >
              {session!.revealAnswer ? "Скрыть ответ" : "Показать ответ на доске"}
            </button>
            <button
              type="button"
              disabled={session!.currentQuestionIdx >= session!.questions.length - 1}
              onClick={() => updateSession({ currentQuestionIdx: session!.currentQuestionIdx + 1 })}
              className="px-3 py-1.5 rounded-lg bg-indigo-600 text-xs font-medium disabled:opacity-40 ml-auto"
            >
              Следующий →
            </button>
          </div>
        </div>
      )}

      {!isFinished && (
      <div className="bg-slate-900 rounded-2xl overflow-hidden border border-slate-800 relative min-h-[260px] flex items-center justify-center">
        <video
          ref={videoRef}
          playsInline
          autoPlay
          muted
          className="absolute w-px h-px opacity-0 pointer-events-none"
        />
        <canvas ref={canvasRef} className={cameraActive ? "w-full h-auto block" : "hidden"} />
        {cameraActive && session && (
          <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2 pointer-events-none">
            <div
              className={`px-3 py-1.5 rounded-xl backdrop-blur-sm border text-xs font-semibold flex items-center gap-1.5 shadow-lg ${
                progress.allAnswered
                  ? "bg-emerald-950/85 border-emerald-500/70 text-emerald-200"
                  : "bg-slate-950/80 border-slate-700/80 text-white"
              }`}
            >
              <span>Ответило:</span>
              <span className="font-bold tabular-nums text-emerald-300">
                {progress.answeredCount} / {progress.totalCount}
              </span>
            </div>
            <div
              className={`px-2.5 py-1.5 rounded-xl backdrop-blur-sm border text-xs font-semibold shadow-lg ${
                progress.allAnswered
                  ? "bg-emerald-950/85 border-emerald-500/70 text-emerald-200"
                  : "bg-slate-950/75 border-slate-700/70 text-slate-200"
              }`}
            >
              {progress.allAnswered ? "Все ответили!" : `Ждём: ${progress.unansweredCount}`}
            </div>
          </div>
        )}
        {!cameraActive && (
          <button
            type="button"
            disabled={!arReady || isStarting}
            onClick={startCamera}
            className="px-5 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 font-semibold text-sm disabled:opacity-50"
          >
            {!arReady ? "Загрузка детектора..." : isStarting ? "Запуск..." : "Включить камеру"}
          </button>
        )}
      </div>
      )}

      {cameraActive && (
        <button
          type="button"
          onClick={stopCamera}
          className="w-full py-2.5 rounded-xl bg-rose-600/20 border border-rose-500/40 text-rose-300 text-sm font-medium"
        >
          Остановить камеру
        </button>
      )}

      {statusMsg && <div className="text-xs text-rose-400">{statusMsg}</div>}

      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Статус класса
            </h3>
            <span className="text-xs font-bold text-emerald-300 tabular-nums">
              {progress.answeredCount} / {progress.totalCount}
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { key: "all", label: `Все (${progress.classTotalCount})` },
                { key: "answered", label: `Ответили (${progress.answeredCount})` },
                { key: "unanswered", label: `Не ответили (${progress.unansweredCount})` },
                ...(progress.absentCount > 0
                  ? [{ key: "absent" as const, label: `Нет (${progress.absentCount})` }]
                  : []),
              ] as const
            ).map((tab) => {
              const active = studentFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setStudentFilter(tab.key)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium transition ${
                    active
                      ? "bg-indigo-600 text-white"
                      : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {!isFinished && progress.answeredCount > 0 && progress.unansweredCount > 0 && (
          <button
            type="button"
            disabled={bulkUpdatingAbsent}
            onClick={markRemainingAbsent}
            className="w-full py-2 px-3 rounded-xl bg-slate-800/80 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 inline-flex items-center justify-center gap-1.5 transition disabled:opacity-50"
          >
            <UserX className="w-3.5 h-3.5 text-amber-400" />
            <span>
              Отметить оставшихся ({progress.unansweredCount}) отсутствующими
            </span>
          </button>
        )}

        {progress.classTotalCount === 0 ? (
          <div className="text-xs text-slate-400 py-3 text-center">
            {session ? "В классе нет учеников" : "Загрузка списка класса..."}
          </div>
        ) : filteredStudents.length === 0 ? (
          <div
            className={`text-xs py-3 text-center font-medium ${
              studentFilter === "unanswered" ? "text-emerald-400" : "text-slate-400"
            }`}
          >
            {studentFilter === "unanswered"
              ? "Все присутствующие ученики ответили на этот вопрос!"
              : studentFilter === "absent"
              ? "Все ученики на месте"
              : "Пока никто не ответил"}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {filteredStudents.map((st) => {
              const ans = localScans[st.markerId];
              const isAbsent = !ans && absentSet.has(st.id);
              let cardStyle = "bg-slate-950/60 border-slate-800 text-slate-400";
              let badgeStyle = "bg-slate-800/80 text-slate-400";
              let badgeText = "Ожидание";

              if (ans) {
                if (session?.revealAnswer && currentQuestion?.correctOption) {
                  const isCorrect = ans === currentQuestion.correctOption;
                  cardStyle = isCorrect
                    ? "bg-emerald-950/60 border-emerald-600/80 text-emerald-100"
                    : "bg-rose-950/60 border-rose-600/80 text-rose-100";
                  badgeStyle = isCorrect
                    ? "bg-emerald-500/20 text-emerald-300"
                    : "bg-rose-500/20 text-rose-300";
                  badgeText = ans;
                } else {
                  cardStyle = "bg-indigo-950/70 border-indigo-500/80 text-indigo-100";
                  badgeStyle = "bg-emerald-500/20 text-emerald-300";
                  badgeText = `✓ ${ans}`;
                }
              } else if (isAbsent) {
                cardStyle =
                  "bg-slate-950/30 border-slate-800/70 border-dashed text-slate-500 opacity-75";
                badgeStyle = "bg-slate-800/60 text-slate-400";
                badgeText = "Отсутствует";
              }

              return (
                <div
                  key={st.id}
                  className={`px-3 py-2 rounded-xl border flex items-center justify-between gap-2 transition ${cardStyle}`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-xs font-mono opacity-60 shrink-0">#{st.markerId}</span>
                    <span
                      className={`text-sm font-medium truncate ${isAbsent ? "line-through" : ""}`}
                    >
                      {st.fullName}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className={`text-xs font-bold px-2 py-0.5 rounded-md ${badgeStyle}`}
                    >
                      {badgeText}
                    </span>
                    {!isFinished && !ans && (
                      <button
                        type="button"
                        disabled={updatingAbsentId === st.id}
                        onClick={() => toggleAbsent(st.id)}
                        title={
                          isAbsent ? "Вернуть в присутствующие" : "Отметить отсутствующим"
                        }
                        className={`px-2 py-0.5 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 transition disabled:opacity-50 ${
                          isAbsent
                            ? "bg-slate-800 hover:bg-slate-700 text-slate-200"
                            : "bg-slate-800 hover:bg-amber-600/80 text-slate-300 hover:text-white"
                        }`}
                      >
                        {isAbsent ? (
                          <RotateCcw className="w-3 h-3" />
                        ) : (
                          <UserX className="w-3 h-3" />
                        )}
                        <span>{isAbsent ? "Вернуть" : "Нет"}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export default function ScanPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-950 text-slate-300 flex items-center justify-center">
          Загрузка сканера...
        </div>
      }
    >
      <ScanContent />
    </Suspense>
  );
}
