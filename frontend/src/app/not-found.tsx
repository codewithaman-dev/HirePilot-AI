import Link from "next/link";
import { ArrowLeft, Compass } from "lucide-react";

import { AppShell } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card";

export default function NotFound() {
  return (
    <AppShell>
      <Card className="border-border bg-card">
        <CardHeader>
          <div className="flex items-center gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-border bg-background text-hp-accent">
              <Compass className="size-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-base font-semibold leading-none tracking-tight text-foreground">
                Page not found (404)
              </h1>
              <CardDescription className="mt-1.5">
                The requested HirePilot AI route does not exist or has moved.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2.5">
          <Button asChild variant="accent" size="sm">
            <Link href="/dashboard">
              <ArrowLeft className="size-4" aria-hidden="true" />
              Back to Dashboard
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href="/">Go to Home</Link>
          </Button>
        </CardContent>
      </Card>
    </AppShell>
  );
}
