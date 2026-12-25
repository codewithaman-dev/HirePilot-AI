"use client";

import type { ReactNode } from "react";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { Toaster } from "sonner";

import { PUBLIC_MARKETING_ROUTES } from "@/lib/auth-redirect";

// Lazy-load workspace providers so public marketing pages skip React Query, Motion, Tooltip, and Supabase client JS.
const AppProviders = dynamic(() =>
  import("@/app/app-providers").then((mod) => mod.AppProviders)
);

function isPublicMarketing(pathname: string | null): boolean {
  if (!pathname) return false;
  return PUBLIC_MARKETING_ROUTES.some((route) =>
    route === "/"
      ? pathname === "/"
      : pathname === route || pathname.startsWith(`${route}/`)
  );
}

export function Providers({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const content = isPublicMarketing(pathname) ? (
    children
  ) : (
    <AppProviders>{children}</AppProviders>
  );

  return (
    <>
      {content}
      <Toaster position="top-right" richColors closeButton />
    </>
  );
}
