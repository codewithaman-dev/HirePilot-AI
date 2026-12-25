import { cn } from "@/lib/utils";

export interface SectionHeadingProps {
  eyebrow?: string;
  title: string;
  description?: string;
  as?: "h1" | "h2";
  align?: "left" | "center";
  className?: string;
}

export function SectionHeading({
  eyebrow,
  title,
  description,
  as = "h2",
  align = "left",
  className,
}: SectionHeadingProps) {
  const Heading = as;
  const centered = align === "center";

  return (
    <div
      className={cn(
        "space-y-3",
        centered && "mx-auto max-w-2xl text-center",
        !centered && "max-w-3xl",
        className
      )}
    >
      {eyebrow ? (
        <p className="inline-flex items-center rounded-md border border-hp-accent/20 bg-hp-accent-soft px-2.5 py-1 text-xs font-medium text-hp-accent-text">
          {eyebrow}
        </p>
      ) : null}
      <Heading
        className={cn(
          "font-semibold text-foreground",
          as === "h1"
            ? "text-[clamp(2rem,4vw,3.125rem)] leading-[1.1] tracking-[-0.03em]"
            : "text-2xl leading-tight tracking-[-0.02em] sm:text-3xl"
        )}
      >
        {title}
      </Heading>
      {description ? (
        <p
          className={cn(
            "text-sm leading-relaxed text-muted-foreground sm:text-base",
            centered && "mx-auto max-w-2xl"
          )}
        >
          {description}
        </p>
      ) : null}
    </div>
  );
}
