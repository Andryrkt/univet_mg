import { SignJWT, jwtVerify } from "jose";
import bcrypt from "bcryptjs";
import type { Role } from "@prisma/client";
import { validateUserSession } from "@/lib/user-sessions";

const SESSION_COOKIE = "session";
const secret = new TextEncoder().encode(process.env.JWT_SECRET ?? "dev-secret-change-me");

export type AuthPayload = {
  sub: string;
  email: string;
  role: Role;
  name: string;
  // Identifiant de la ligne UserSession
  sid: string;
};

export async function hashPassword(password: string) {
  return bcrypt.hash(password, 10);
}

export const PASSWORD_MIN_LENGTH = 8;

// Règle commune à la création de compte, au changement et à la réinitialisation
export function passwordError(password: unknown): string | null {
  if (typeof password !== "string" || password.length < PASSWORD_MIN_LENGTH) {
    return `Le mot de passe doit contenir au moins ${PASSWORD_MIN_LENGTH} caractères`;
  }
  if (password.length > 200) return "Le mot de passe est trop long";
  return null;
}

export async function verifyPassword(password: string, hash: string) {
  return bcrypt.compare(password, hash);
}

export async function signSession(payload: AuthPayload) {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(secret);
}

export async function verifySession(token: string): Promise<AuthPayload | null> {
  try {
    const { payload } = await jwtVerify(token, secret);
    return payload as unknown as AuthPayload;
  } catch {
    return null;
  }
}

export function sessionCookieOptions() {
  return {
    name: SESSION_COOKIE,
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  };
}

export { SESSION_COOKIE };

export async function getAuthUser(request: Request): Promise<AuthPayload | null> {
  const cookieHeader = request.headers.get("cookie");
  if (!cookieHeader) return null;

  const token = cookieHeader
    .split(";")
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${SESSION_COOKIE}=`))
    ?.slice(SESSION_COOKIE.length + 1);

  if (!token) return null;
  const payload = await verifySession(token);
  // Les jetons émis avant le suivi des connexions n'ont pas de session : ils ne
  // pourraient pas être révoqués, ils sont donc refusés (une reconnexion suffit).
  if (!payload?.sid) return null;
  if (!(await validateUserSession(payload.sid))) return null;
  return payload;
}

export function hasRole(user: AuthPayload, roles: Role[]) {
  return roles.includes(user.role);
}
