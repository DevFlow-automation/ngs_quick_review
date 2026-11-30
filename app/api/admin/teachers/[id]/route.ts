import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/adminAuth";
import { archiveSessionsBeforeDelete } from "@/lib/sessionLifecycle";

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, { params }: RouteContext) {
  try {
    const { admin, error } = await requireAdmin(req);
    if (error || !admin) return error;

    const { id } = await params;
    const body = await req.json();
    const { fullName, subject, pinCode, role } = body as {
      fullName?: string;
      subject?: string;
      pinCode?: string;
      role?: "TEACHER" | "ADMIN";
    };

    const existing = await prisma.teacher.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Учитель не найден" }, { status: 404 });
    }

    const data: {
      fullName?: string;
      subject?: string;
      pinCode?: string;
      role?: "TEACHER" | "ADMIN";
    } = {};

    if (typeof fullName === "string") {
      const clean = fullName.trim();
      if (!clean) {
        return NextResponse.json({ error: "ФИО не может быть пустым" }, { status: 400 });
      }
      data.fullName = clean;
    }

    if (typeof subject === "string") {
      const clean = subject.trim();
      if (!clean) {
        return NextResponse.json({ error: "Предмет не может быть пустым" }, { status: 400 });
      }
      data.subject = clean;
    }

    if (typeof pinCode === "string" && pinCode.trim().length > 0) {
      const clean = pinCode.trim();
      if (clean.length < 4 || clean.length > 12) {
        return NextResponse.json(
          { error: "PIN-код должен содержать от 4 до 12 символов" },
          { status: 400 }
        );
      }
      data.pinCode = clean;
    }

    if (role === "TEACHER" || role === "ADMIN") {
      if (existing.role === "ADMIN" && role === "TEACHER") {
        const adminCount = await prisma.teacher.count({ where: { role: "ADMIN" } });
        if (adminCount <= 1) {
          return NextResponse.json(
            { error: "Нельзя снять права у единственного администратора" },
            { status: 400 }
          );
        }
      }
      data.role = role;
    }

    const updated = await prisma.teacher.update({
      where: { id },
      data,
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

    return NextResponse.json({
      ...updated,
      createdAt: updated.createdAt.toISOString(),
    });
  } catch (error) {
    console.error("PATCH /api/admin/teachers/[id] error:", error);
    return NextResponse.json({ error: "Ошибка обновления учителя" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: RouteContext) {
  try {
    const { admin, error } = await requireAdmin(req);
    if (error || !admin) return error;

    const { id } = await params;

    if (id === admin.id) {
      return NextResponse.json(
        { error: "Нельзя удалить свой собственный аккаунт администратора" },
        { status: 400 }
      );
    }

    const target = await prisma.teacher.findUnique({ where: { id } });
    if (!target) {
      return NextResponse.json({ error: "Учитель не найден" }, { status: 404 });
    }

    if (target.role === "ADMIN") {
      const adminCount = await prisma.teacher.count({ where: { role: "ADMIN" } });
      if (adminCount <= 1) {
        return NextResponse.json(
          { error: "Нельзя удалить единственного администратора" },
          { status: 400 }
        );
      }
    }

    // Сохраняем в архив все сессии этого учителя, чтобы его ФИО и результаты остались навсегда
    await archiveSessionsBeforeDelete(
      { teacherId: id },
      { onlyWithResponses: false, closeReason: "ARCHIVED_ON_DELETE" }
    );

    await prisma.teacher.delete({ where: { id } });
    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error("DELETE /api/admin/teachers/[id] error:", error);
    return NextResponse.json({ error: "Ошибка удаления учителя" }, { status: 500 });
  }
}
