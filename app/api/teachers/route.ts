import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { clearAuthCookie, requireAdmin, setAuthCookie } from "@/lib/adminAuth";

export async function GET() {
  try {
    const teachers = await prisma.teacher.findMany({
      orderBy: { fullName: "asc" },
      select: {
        id: true,
        fullName: true,
        subject: true,
        role: true,
      },
    });
    return NextResponse.json(teachers);
  } catch (error) {
    console.error("GET /api/teachers error:", error);
    return NextResponse.json({ error: "Ошибка загрузки учителей" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    // Выход из аккаунта
    if (body.action === "logout") {
      const res = NextResponse.json({ ok: true });
      clearAuthCookie(res);
      return res;
    }

    // Вход по PIN-коду
    if (body.action === "login") {
      const { teacherId, pinCode } = body as { teacherId?: string; pinCode?: string };
      if (!teacherId || !pinCode) {
        return NextResponse.json({ error: "Укажите учителя и PIN" }, { status: 400 });
      }
      const teacher = await prisma.teacher.findUnique({ where: { id: teacherId } });
      if (!teacher || teacher.pinCode !== String(pinCode).trim()) {
        return NextResponse.json({ error: "Неверный PIN-код" }, { status: 401 });
      }
      const payload = {
        id: teacher.id,
        fullName: teacher.fullName,
        subject: teacher.subject,
        role: teacher.role,
      };
      const res = NextResponse.json(payload);
      setAuthCookie(res, { id: teacher.id, role: teacher.role });
      return res;
    }

    // Добавление нового учителя: если учителя уже есть, создавать может только ADMIN
    const existingCount = await prisma.teacher.count();
    let isBootstrap = false;
    if (existingCount > 0) {
      const { error } = await requireAdmin(req);
      if (error) {
        return NextResponse.json(
          { error: "Добавлять учителей может только администратор в админ-панели" },
          { status: 403 }
        );
      }
    } else {
      isBootstrap = true;
    }

    const { fullName, subject, pinCode, role } = body as {
      fullName?: string;
      subject?: string;
      pinCode?: string;
      role?: "TEACHER" | "ADMIN";
    };

    if (!fullName?.trim() || !subject?.trim() || !pinCode?.trim()) {
      return NextResponse.json(
        { error: "Заполните ФИО, предмет и PIN-код" },
        { status: 400 }
      );
    }

    const created = await prisma.teacher.create({
      data: {
        fullName: fullName.trim(),
        subject: subject.trim(),
        pinCode: pinCode.trim(),
        role: isBootstrap ? "ADMIN" : role === "ADMIN" ? "ADMIN" : "TEACHER",
      },
      select: {
        id: true,
        fullName: true,
        subject: true,
        role: true,
      },
    });

    const res = NextResponse.json(created, { status: 201 });
    if (isBootstrap) {
      setAuthCookie(res, { id: created.id, role: created.role });
    }
    return res;
  } catch (error) {
    console.error("POST /api/teachers error:", error);
    return NextResponse.json({ error: "Ошибка сохранения учителя" }, { status: 500 });
  }
}
