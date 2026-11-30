import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/adminAuth";
import { ensureArchiveTable } from "@/lib/sessionLifecycle";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: RouteContext) {
  const { error } = await requireAdmin(req);
  if (error) return error;

  try {
    await ensureArchiveTable();
    const { id } = await params;

    const record = await prisma.sessionArchive.findUnique({ where: { id } });
    if (!record) {
      return NextResponse.json({ error: "Запись архива не найдена" }, { status: 404 });
    }

    return NextResponse.json({
      ...record,
      startedAt: record.startedAt.toISOString(),
      closedAt: record.closedAt.toISOString(),
      createdAt: record.createdAt.toISOString(),
    });
  } catch (error) {
    console.error("GET /api/admin/results/[id] error:", error);
    return NextResponse.json({ error: "Ошибка загрузки детального отчёта" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: RouteContext) {
  try {
    const { error } = await requireAdmin(req);
    if (error) return error;

    await ensureArchiveTable();
    const { id } = await params;

    const record = await prisma.sessionArchive.findUnique({ where: { id } });
    if (!record) {
      return NextResponse.json({ error: "Запись архива не найдена" }, { status: 404 });
    }

    await prisma.sessionArchive.delete({ where: { id } });
    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error("DELETE /api/admin/results/[id] error:", error);
    return NextResponse.json({ error: "Ошибка удаления записи архива" }, { status: 500 });
  }
}
