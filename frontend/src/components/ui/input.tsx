import * as React from "react";

import { cn } from "@/lib/utils";

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "flex h-9 w-full min-w-0 rounded-md border border-[#E2E8F0] bg-white px-3 py-1 text-sm text-[#101828] shadow-xs transition-[color,box-shadow] outline-none placeholder:text-[#667085] selection:bg-[#635BFF]/15 selection:text-[#101828] file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-[#101828] focus-visible:border-[#635BFF] focus-visible:ring-3 focus-visible:ring-[#635BFF]/20 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20",
        className
      )}
      {...props}
    />
  );
}

export { Input };
