export type ScanAnswerLetter = "A" | "B" | "C" | "D";

export type StudentFilter = "all" | "answered" | "unanswered";

export interface ScanStudent {
  id: string;
  fullName: string;
  markerId: number;
}

export interface ClassScanProgress<T extends ScanStudent = ScanStudent> {
  totalCount: number;
  answeredCount: number;
  unansweredCount: number;
  progressPercent: number;
  allAnswered: boolean;
  answeredStudents: T[];
  unansweredStudents: T[];
}

export function computeClassScanProgress<T extends ScanStudent>(
  students: readonly T[],
  scansByMarker: Readonly<Record<number, ScanAnswerLetter | undefined>>
): ClassScanProgress<T> {
  const answeredStudents: T[] = [];
  const unansweredStudents: T[] = [];

  for (const student of students) {
    if (scansByMarker[student.markerId]) {
      answeredStudents.push(student);
    } else {
      unansweredStudents.push(student);
    }
  }

  const totalCount = students.length;
  const answeredCount = answeredStudents.length;
  const unansweredCount = unansweredStudents.length;
  const progressPercent =
    totalCount > 0 ? Math.round((answeredCount / totalCount) * 100) : 0;

  return {
    totalCount,
    answeredCount,
    unansweredCount,
    progressPercent,
    allAnswered: totalCount > 0 && answeredCount === totalCount,
    answeredStudents,
    unansweredStudents,
  };
}

export function filterScanStudents<T extends ScanStudent>(
  students: readonly T[],
  scansByMarker: Readonly<Record<number, ScanAnswerLetter | undefined>>,
  filter: StudentFilter
): T[] {
  if (filter === "all") return [...students];
  if (filter === "answered") {
    return students.filter((s) => Boolean(scansByMarker[s.markerId]));
  }
  return students.filter((s) => !scansByMarker[s.markerId]);
}
