import test from "node:test";
import assert from "node:assert/strict";
import {
  computeClassScanProgress,
  filterScanStudents,
  type ScanStudent,
} from "./scanProgress";

const STUDENTS: ScanStudent[] = [
  { id: "s1", fullName: "Алия Нурлан", markerId: 1 },
  { id: "s2", fullName: "Дамир Серик", markerId: 2 },
  { id: "s3", fullName: "Елена Ким", markerId: 3 },
  { id: "s4", fullName: "Тимур Алиев", markerId: 4 },
];

test("computeClassScanProgress counts only class students and ignores unknown markers", () => {
  const progress = computeClassScanProgress(STUDENTS, {
    1: "A",
    3: "C",
    99: "D",
  });

  assert.equal(progress.totalCount, 4);
  assert.equal(progress.answeredCount, 2);
  assert.equal(progress.unansweredCount, 2);
  assert.equal(progress.progressPercent, 50);
  assert.equal(progress.allAnswered, false);
  assert.deepEqual(
    progress.answeredStudents.map((s) => s.id),
    ["s1", "s3"]
  );
  assert.deepEqual(
    progress.unansweredStudents.map((s) => s.id),
    ["s2", "s4"]
  );
});

test("computeClassScanProgress marks allAnswered when every student answered", () => {
  const progress = computeClassScanProgress(STUDENTS, {
    1: "A",
    2: "B",
    3: "C",
    4: "D",
  });

  assert.equal(progress.answeredCount, 4);
  assert.equal(progress.unansweredCount, 0);
  assert.equal(progress.progressPercent, 100);
  assert.equal(progress.allAnswered, true);
});

test("computeClassScanProgress handles empty class safely", () => {
  const progress = computeClassScanProgress([], { 1: "A" });

  assert.equal(progress.totalCount, 0);
  assert.equal(progress.answeredCount, 0);
  assert.equal(progress.unansweredCount, 0);
  assert.equal(progress.progressPercent, 0);
  assert.equal(progress.allAnswered, false);
});

test("filterScanStudents filters all, answered, and unanswered students", () => {
  const scans = { 2: "B" as const, 4: "A" as const };

  assert.deepEqual(
    filterScanStudents(STUDENTS, scans, "all").map((s) => s.id),
    ["s1", "s2", "s3", "s4"]
  );
  assert.deepEqual(
    filterScanStudents(STUDENTS, scans, "answered").map((s) => s.id),
    ["s2", "s4"]
  );
  assert.deepEqual(
    filterScanStudents(STUDENTS, scans, "unanswered").map((s) => s.id),
    ["s1", "s3"]
  );
});
