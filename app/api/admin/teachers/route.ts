import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/adminAuth";
import { ensureArchiveTable } from "@/lib/sessionLifecycle";

export async function GET(req: NextRequest) {
  const { error } = await requireAdmin(req);
  if (error) return error;

  try {
    await ensureArchiveTable();

    const [teachers, archiveCounts] = await Promise.all([
      prisma.teacher.findMany({
        orderBy: [{ role: "desc" }, { fullName: "asc" }],
        select: {
          id: true,
          fullName: true,
          subject: true,
          pinCode: true,
          role: true,
          createdAt: true,
          _count: {
            select: {
              quizzes: true,
              sessions: true,
            },
          },
        },
      }),
      prisma.sessionArchive.groupBy({
        by: ["teacherId"],
        _count: { id: true },
        where: { teacherId: { not: null } },
      }),
    ]);

    const archiveMap = new Map(
      archiveCounts
        .filter((a) => a.teacherId)
        .map((a) => [a.teacherId as string, a._count.id])
    );

    const enriched = teachers.map((t) => ({
      ...t,
      createdAt: t.createdAt.toISOString(),
      archivedSessionsCount: archiveMap.get(t.id) ?? 0,
    }));

    return NextResponse.json(enriched);
  } catch (error) {
    console.error("GET /api/admin/teachers error:", error);
    return NextResponse.json({ error: "Ошибка загрузки списка учителей" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const { error } = await requireAdmin(req);
    if (error) return error;

    const body = await req.json();
    const { fullName, subject, pinCode, role } = body as {
      fullName?: string;
      subject?: string;
      pinCode?: string;
      role?: "TEACHER" | "ADMIN";
    };

    const cleanName = fullName?.trim() ?? "";
    const cleanSubject = subject?.trim() ?? "";
    const cleanPin = String(pinCode ?? "").trim();

    if (!cleanName || !cleanSubject || !cleanPin) {
      return NextResponse.json(
        { error: "Заполните ФИО, предмет и PIN-код" },
        { status: 400 }
      );
    }

    if (cleanPin.length < 4 || cleanPin.length > 12) {
      return NextResponse.json(
        { error: "PIN-код должен содержать от 4 до 12 символов" },
        { status: 400 }
      );
    }

    const created = await prisma.teacher.create({
      data: {
        fullName: cleanName,
        subject: cleanSubject,
        pinCode: cleanPin,
        role: role === "ADMIN" ? "ADMIN" : "TEACHER",
      },
      select: {
        id: true,
        fullName: true,
        subject: true,
        pinCode: true,
        role: true,
        createdAt: true,
        _count: {
          select: {
            quizzes: true,
            sessions: true,
          },
        },
      },
    });

    return NextResponse.json(
      {
        ...created,
        createdAt: created.createdAt.toISOString(),
        archivedSessionsCount: 0,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/admin/teachers error:", error);
    return NextResponse.json({ error: "Ошибка добавления учителя" }, { status: 500 });
  }
}
