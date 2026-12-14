import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  clearAuthCookie,
  getAuthenticatedTeacher,
  setAuthCookie,
} from "@/lib/adminAuth";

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

    // Регистрация нового учителя (первый профиль в пустой базе становится ADMIN)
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

    const existingCount = await prisma.teacher.count();
    const isBootstrap = existingCount === 0;
    const caller = isBootstrap ? null : await getAuthenticatedTeacher(req);
    const callerIsAdmin = caller?.role === "ADMIN";
    const assignedRole = isBootstrap
      ? "ADMIN"
      : callerIsAdmin && role === "ADMIN"
        ? "ADMIN"
        : "TEACHER";

    const created = await prisma.teacher.create({
      data: {
        fullName: cleanName,
        subject: cleanSubject,
        pinCode: cleanPin,
        role: assignedRole,
      },
      select: {
        id: true,
        fullName: true,
        subject: true,
        role: true,
      },
    });

    const res = NextResponse.json(created, { status: 201 });
    if (isBootstrap || !callerIsAdmin) {
      setAuthCookie(res, { id: created.id, role: created.role });
    }
    return res;
  } catch (error) {
    console.error("POST /api/teachers error:", error);
    return NextResponse.json({ error: "Ошибка сохранения учителя" }, { status: 500 });
  }
}
