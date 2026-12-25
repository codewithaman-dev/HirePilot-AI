import Link from "next/link";
import { ArrowLeft, Compass } from "lucide-react";

import { AppShell } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default function NotFound() {
  return (
    <AppShell>
      <Card className="border-[#E2E8F0] bg-white">
        <CardHeader>
          <div className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-[#635BFF]">
              <Compass className="size-5" aria-hidden="true" />
            </div>
            <div>
              <CardTitle className="text-base">Page not found (404)</CardTitle>
              <CardDescription>
                The requested HirePilot AI route does not exist or has moved.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <Button asChild variant="accent" size="sm">
            <Link href="/">
              <ArrowLeft className="size-4" aria-hidden="true" />
              Back to Overview
            </Link>
          </Button>
        </CardContent>
      </Card>
    </AppShell>
  );
}
