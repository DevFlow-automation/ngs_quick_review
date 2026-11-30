import crypto from "crypto";
import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const AUTH_COOKIE_NAME = "ngs_qr_auth";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // 7 days

interface AuthTokenPayload {
  teacherId: string;
  role: "ADMIN" | "TEACHER";
  exp: number;
}

function getSigningSecret(): string {
  return (
    process.env.ADMIN_SESSION_SECRET ||
    process.env.DATABASE_URL ||
    "ngs-quick-review-local-signing-secret"
  );
}

function signPayload(encodedPayload: string): string {
  return crypto
    .createHmac("sha256", getSigningSecret())
    .update(encodedPayload)
    .digest("base64url");
}

export function createAuthToken(teacher: {
  id: string;
  role: "ADMIN" | "TEACHER";
}): string {
  const payload: AuthTokenPayload = {
    teacherId: teacher.id,
    role: teacher.role,
    exp: Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_SECONDS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = signPayload(encoded);
  return `${encoded}.${sig}`;
}

export function verifyAuthToken(token: string | undefined | null): AuthTokenPayload | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expected = signPayload(encoded);
  const sigBuf = Buffer.from(sig, "utf8");
  const expBuf = Buffer.from(expected, "utf8");
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as AuthTokenPayload;
    if (
      !parsed ||
      typeof parsed.teacherId !== "string" ||
      (parsed.role !== "ADMIN" && parsed.role !== "TEACHER") ||
      typeof parsed.exp !== "number"
    ) {
      return null;
    }
    if (parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function setAuthCookie(
  res: NextResponse,
  teacher: { id: string; role: "ADMIN" | "TEACHER" }
): void {
  const token = createAuthToken(teacher);
  res.cookies.set({
    name: AUTH_COOKIE_NAME,
    value: token,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export function clearAuthCookie(res: NextResponse): void {
  res.cookies.set({
    name: AUTH_COOKIE_NAME,
    value: "",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

export async function getAuthenticatedTeacher(req?: NextRequest) {
  let rawToken: string | undefined;
  if (req) {
    rawToken = req.cookies.get(AUTH_COOKIE_NAME)?.value;
  } else {
    const store = await cookies();
    rawToken = store.get(AUTH_COOKIE_NAME)?.value;
  }

  const verified = verifyAuthToken(rawToken);
  if (!verified) return null;

  const teacher = await prisma.teacher.findUnique({
    where: { id: verified.teacherId },
    select: {
      id: true,
      fullName: true,
      subject: true,
      role: true,
    },
  });

  return teacher;
}

export async function requireAdmin(req?: NextRequest) {
  const teacher = await getAuthenticatedTeacher(req);
  if (!teacher) {
    return {
      admin: null,
      error: NextResponse.json(
        { error: "Требуется вход администратора" },
        { status: 401 }
      ),
    };
  }
  if (teacher.role !== "ADMIN") {
    return {
      admin: null,
      error: NextResponse.json(
        { error: "Доступ разрешён только администратору" },
        { status: 403 }
      ),
    };
  }
  return { admin: teacher, error: null };
}
