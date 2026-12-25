export const PROTECTED_APP_ROUTES = [
  "/dashboard",
  "/candidates",
  "/resumes",
  "/jobs",
  "/matching",
  "/assistant",
  "/interviews",
  "/approvals",
  "/evaluations",
  "/settings",
  "/admin",
  "/onboarding",
] as const;

export const PUBLIC_MARKETING_ROUTES = [
  "/",
  "/features",
  "/solutions",
  "/security",
  "/about",
  "/faq",
  "/privacy",
  "/terms",
  "/pricing",
  "/contact",
  "/blog",
  "/robots.txt",
  "/sitemap.xml",
  "/llms.txt",
  "/opengraph-image",
  "/manifest.webmanifest",
] as const;

export const PUBLIC_AUTH_ROUTES = [
  "/login",
  "/signup",
  "/forgot-password",
  "/reset-password",
  "/auth/callback",
] as const;

export const GUEST_ONLY_AUTH_ROUTES = [
  "/login",
  "/signup",
  "/forgot-password",
] as const;

function matchesRoutePrefix(pathname: string, route: string): boolean {
  if (route === "/") {
    return pathname === "/";
  }
  return pathname === route || pathname.startsWith(`${route}/`);
}

export function isProtectedAppRoute(pathname: string): boolean {
  return PROTECTED_APP_ROUTES.some((route) =>
    matchesRoutePrefix(pathname, route)
  );
}

export function isPublicMarketingRoute(pathname: string): boolean {
  return PUBLIC_MARKETING_ROUTES.some((route) =>
    matchesRoutePrefix(pathname, route)
  );
}

export function isPublicAuthRoute(pathname: string): boolean {
  return PUBLIC_AUTH_ROUTES.some((route) =>
    matchesRoutePrefix(pathname, route)
  );
}

export function isGuestOnlyAuthRoute(pathname: string): boolean {
  return GUEST_ONLY_AUTH_ROUTES.some((route) =>
    matchesRoutePrefix(pathname, route)
  );
}

export function resolveSafeRedirectPath(
  nextParam: string | null | undefined,
  fallback = "/onboarding"
): string {
  if (!nextParam) {
    return fallback;
  }

  if (/[\x00-\x1f\x7f]/.test(nextParam)) {
    return fallback;
  }

  const trimmed = nextParam.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/\\")
  ) {
    return fallback;
  }

  try {
    const parsed = new URL(trimmed, "http://localhost");
    if (parsed.origin !== "http://localhost") {
      return fallback;
    }
    if (parsed.pathname === "/auth/callback") {
      return fallback;
    }
  } catch {
    return fallback;
  }

  return trimmed;
}

export type RouteAccessDecision =
  | { action: "allow" }
  | { action: "redirect"; pathname: string; searchParams?: Record<string, string> };

export function evaluateRouteAccess(options: {
  pathname: string;
  search?: string;
  isConfigured: boolean;
  isAuthenticated: boolean;
}): RouteAccessDecision {
  const { pathname, search = "", isConfigured, isAuthenticated } = options;

  if (!isConfigured) {
    return { action: "allow" };
  }

  if (isPublicMarketingRoute(pathname)) {
    return { action: "allow" };
  }

  if (!isAuthenticated && isProtectedAppRoute(pathname)) {
    const safeNext = resolveSafeRedirectPath(
      search ? `${pathname}${search}` : pathname,
      "/dashboard"
    );
    return {
      action: "redirect",
      pathname: "/login",
      searchParams: { next: safeNext },
    };
  }

  if (isAuthenticated && isGuestOnlyAuthRoute(pathname)) {
    return {
      action: "redirect",
      pathname: "/dashboard",
    };
  }

  return { action: "allow" };
}
