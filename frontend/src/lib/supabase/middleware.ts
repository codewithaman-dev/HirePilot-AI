import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { evaluateRouteAccess } from "@/lib/auth-redirect";
import { env, isSupabaseConfigured } from "@/lib/env";

function applyCookies(source: NextResponse, target: NextResponse): NextResponse {
  for (const cookie of source.cookies.getAll()) {
    target.cookies.set(cookie);
  }
  return target;
}

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const configured = isSupabaseConfigured();
  if (!configured) {
    return { response: supabaseResponse, user: null };
  }

  const supabase = createServerClient(env.supabaseUrl, env.supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        );
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const decision = evaluateRouteAccess({
    pathname: request.nextUrl.pathname,
    search: request.nextUrl.search,
    isConfigured: configured,
    isAuthenticated: Boolean(user),
  });

  if (decision.action === "redirect") {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = decision.pathname;
    redirectUrl.search = "";
    if (decision.searchParams) {
      for (const [key, value] of Object.entries(decision.searchParams)) {
        redirectUrl.searchParams.set(key, value);
      }
    }
    const redirectResponse = NextResponse.redirect(redirectUrl);
    return {
      response: applyCookies(supabaseResponse, redirectResponse),
      user,
    };
  }

  return { response: supabaseResponse, user };
}
