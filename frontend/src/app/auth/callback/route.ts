import { NextResponse, type NextRequest } from "next/server";

import { resolveSafeRedirectPath } from "@/lib/auth-redirect";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const ALLOWED_OTP_TYPES = new Set([
  "recovery",
  "signup",
  "email",
  "magiclink",
  "invite",
] as const);

type AllowedOtpType =
  | "recovery"
  | "signup"
  | "email"
  | "magiclink"
  | "invite";

function isAllowedOtpType(value: string | null): value is AllowedOtpType {
  return value !== null && ALLOWED_OTP_TYPES.has(value as AllowedOtpType);
}

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const otpType = searchParams.get("type");

  const defaultNext = otpType === "recovery" ? "/reset-password" : "/onboarding";
  const safeNext = resolveSafeRedirectPath(
    searchParams.get("next"),
    defaultNext
  );
  const errorRedirect =
    otpType === "recovery"
      ? `${origin}/login?error=auth_callback_failed&flow=recovery`
      : `${origin}/login?error=auth_callback_failed`;

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.redirect(errorRedirect);
  }

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      return NextResponse.redirect(errorRedirect);
    }
    return NextResponse.redirect(`${origin}${safeNext}`);
  }

  if (tokenHash && isAllowedOtpType(otpType)) {
    const { error } = await supabase.auth.verifyOtp({
      type: otpType,
      token_hash: tokenHash,
    });
    if (error) {
      return NextResponse.redirect(errorRedirect);
    }
    return NextResponse.redirect(`${origin}${safeNext}`);
  }

  return NextResponse.redirect(errorRedirect);
}
