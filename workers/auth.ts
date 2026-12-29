import { betterAuth } from "better-auth";
import { emailOTP } from "better-auth/plugins";
import { langOf, words } from "../app/i18n/index.ts";
import { take } from "./limits.ts";

/** Sign-in is an email address and a 6-digit code. There are no passwords. */
export function authOf(env: Env, request: Request) {
  const lang = langOf(request);
  return betterAuth({
    appName: "100 Day Challenge",
    baseURL: new URL(request.url).origin,
    basePath: "/api/auth",
    secret: env.AUTH_SECRET,
    database: env.DB,
    telemetry: { enabled: false },
    session: { expiresIn: 60 * 60 * 24 * 365, updateAge: 60 * 60 * 24 * 7 },
    rateLimit: { enabled: true, storage: "database", window: 60, max: 60 },
    advanced: { ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] } },
    plugins: [
      emailOTP({
        otpLength: 6,
        expiresIn: 300,
        allowedAttempts: 3,
        // Friends who join together share one network. The limits on codes further down do the guarding.
        rateLimit: { window: 60, max: 40 },
        async sendVerificationOTP({ email, otp }) {
          const t = words[lang].email;
          if (import.meta.env.DEV) console.log(`[code] ${email} ${otp}`);
          await env.EMAIL.send({
            to: email,
            from: { email: "codes@100daychallenge.app", name: words[lang].name },
            subject: t.subject(otp),
            text: `${t.body(otp)}\n\n${t.ignore}`,
          });
        },
      }),
    ],
  });
}

/** The only sign-in addresses that are open; everything else the library offers stays shut. */
const OPEN = new Set(["/api/auth/email-otp/send-verification-otp", "/api/auth/sign-in/email-otp", "/api/auth/sign-out", "/api/auth/get-session"]);

export async function handleAuth(request: Request, url: URL, env: Env): Promise<Response> {
  if (!OPEN.has(url.pathname)) return new Response("Not found", { status: 404 });
  if (url.pathname.endsWith("send-verification-otp")) {
    const { email } = await request.clone().json<{ email?: unknown }>().catch(() => ({ email: undefined }));
    const address = typeof email === "string" ? email.trim().toLowerCase() : "";
    const from = request.headers.get("cf-connecting-ip") ?? "here";
    const allowed = address && (await take(env.DB, `code:${address}`, 5, 3600)) && (await take(env.DB, `code-from:${from}`, 20, 3600));
    if (!allowed) return Response.json({ code: "TOO_MANY_CODES" }, { status: address ? 429 : 400 });
  }
  return authOf(env, request).handler(request);
}

export async function personIdOf(request: Request, env: Env): Promise<string | null> {
  if (!request.headers.get("cookie")?.includes("better-auth")) return null;
  const session = await authOf(env, request).api.getSession({ headers: request.headers });
  return session?.user.id ?? null;
}
