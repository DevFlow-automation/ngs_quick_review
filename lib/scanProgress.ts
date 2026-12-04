export type ScanAnswerLetter = "A" | "B" | "C" | "D";

export type StudentFilter = "all" | "answered" | "unanswered" | "absent";

export interface ScanStudent {
  id: string;
  fullName: string;
  markerId: number;
}

export interface ClassScanProgress<T extends ScanStudent = ScanStudent> {
  totalCount: number;
  classTotalCount: number;
  absentCount: number;
  answeredCount: number;
  unansweredCount: number;
  progressPercent: number;
  allAnswered: boolean;
  answeredStudents: T[];
  unansweredStudents: T[];
  absentStudents: T[];
}

export function computeClassScanProgress<T extends ScanStudent>(
  students: readonly T[],
  scansByMarker: Readonly<Record<number, ScanAnswerLetter | undefined>>,
  absentStudentIds: readonly string[] = []
): ClassScanProgress<T> {
  const absentSet = new Set(absentStudentIds);
  const answeredStudents: T[] = [];
  const unansweredStudents: T[] = [];
  const absentStudents: T[] = [];

  for (const student of students) {
    if (scansByMarker[student.markerId]) {
      answeredStudents.push(student);
    } else if (absentSet.has(student.id)) {
      absentStudents.push(student);
    } else {
      unansweredStudents.push(student);
    }
  }

  const classTotalCount = students.length;
  const absentCount = absentStudents.length;
  const totalCount = answeredStudents.length + unansweredStudents.length;
  const answeredCount = answeredStudents.length;
  const unansweredCount = unansweredStudents.length;
  const progressPercent =
    totalCount > 0 ? Math.round((answeredCount / totalCount) * 100) : 0;

  return {
    totalCount,
    classTotalCount,
    absentCount,
    answeredCount,
    unansweredCount,
    progressPercent,
    allAnswered: totalCount > 0 && unansweredCount === 0,
    answeredStudents,
    unansweredStudents,
    absentStudents,
  };
}

export function filterScanStudents<T extends ScanStudent>(
  students: readonly T[],
  scansByMarker: Readonly<Record<number, ScanAnswerLetter | undefined>>,
  filter: StudentFilter,
  absentStudentIds: readonly string[] = []
): T[] {
  const absentSet = new Set(absentStudentIds);

  if (filter === "answered") {
    return students.filter((s) => Boolean(scansByMarker[s.markerId]));
  }
  if (filter === "absent") {
    return students.filter((s) => !scansByMarker[s.markerId] && absentSet.has(s.id));
  }
  if (filter === "unanswered") {
    return students.filter((s) => !scansByMarker[s.markerId] && !absentSet.has(s.id));
  }

  // "all": присутствующие сначала (по markerId), отсутствующие в конце
  const present: T[] = [];
  const absent: T[] = [];
  for (const s of students) {
    if (!scansByMarker[s.markerId] && absentSet.has(s.id)) {
      absent.push(s);
    } else {
      present.push(s);
    }
  }
  return [...present, ...absent];
}
