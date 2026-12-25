"use client";

import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircle, CheckCircle2, Loader2, Send } from "lucide-react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { env } from "@/lib/env";

const contactSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Please enter at least 2 characters.")
    .max(120, "Name must be 120 characters or fewer."),
  email: z
    .string()
    .trim()
    .email("Please enter a valid email address.")
    .max(254, "Email must be 254 characters or fewer."),
  company: z
    .string()
    .trim()
    .max(120, "Company must be 120 characters or fewer.")
    .optional(),
  message: z
    .string()
    .trim()
    .min(10, "Please share at least 10 characters about your inquiry.")
    .max(2000, "Message must be 2,000 characters or fewer."),
  website: z.string().max(200).optional(),
});

type ContactFormValues = z.infer<typeof contactSchema>;

export function ContactForm() {
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ContactFormValues>({
    resolver: zodResolver(contactSchema),
    defaultValues: {
      name: "",
      email: "",
      company: "",
      message: "",
      website: "",
    },
  });

  async function onSubmit(values: ContactFormValues) {
    setServerError(null);
    setSubmitted(false);

    let response: Response;
    try {
      response = await fetch(`${env.apiUrl}/api/v1/contact`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          name: values.name,
          email: values.email,
          company: values.company || undefined,
          message: values.message,
          website: values.website || "",
        }),
      });
    } catch {
      const msg =
        "Unable to reach the contact API right now. Ensure the backend service is running and try again.";
      setServerError(msg);
      toast.error(msg);
      return;
    }

    if (!response.ok) {
      let detail = "";
      try {
        const payload = (await response.json()) as {
          detail?: unknown;
          error?: { message?: string };
        };
        detail =
          payload.error?.message ||
          (typeof payload.detail === "string" ? payload.detail : "");
      } catch {
        detail = "";
      }

      const fallback =
        response.status === 503
          ? "Contact storage is not ready yet. Configure Supabase and apply migration 011_contact_submissions.sql before submitting."
          : `Submission failed (${response.status}). Please review your entries and try again.`;
      const message = detail || fallback;
      setServerError(message);
      toast.error(message);
      return;
    }

    setSubmitted(true);
    reset();
    toast.success("Your message has been received.");
  }

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      noValidate
      className="space-y-5 rounded-xl border border-border bg-card p-6"
    >
      <div className="space-y-1">
        <h2 className="text-base font-semibold text-foreground">
          Send an inquiry
        </h2>
        <p className="text-xs text-muted-foreground">
          Submissions are validated and stored securely via the backend
          service-role API (`POST /api/v1/contact`).
        </p>
      </div>

      {submitted ? (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-lg border border-hp-success/30 bg-hp-success-soft px-4 py-3 text-sm text-hp-success-text"
        >
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p>
            Thank you. Your inquiry has been received and saved for review.
          </p>
        </div>
      ) : null}

      {serverError ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-hp-error/30 bg-hp-error-soft px-4 py-3 text-sm text-hp-error-text"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p>{serverError}</p>
        </div>
      ) : null}

      {/* Hidden honeypot field to deter automated spam */}
      <div className="sr-only" aria-hidden="true">
        <label htmlFor="contact-website">Website</label>
        <input
          id="contact-website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          {...register("website")}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="contact-name">Full name</Label>
          <Input
            id="contact-name"
            type="text"
            autoComplete="name"
            placeholder="Jordan Lee"
            className="min-h-11 md:min-h-10"
            aria-invalid={Boolean(errors.name)}
            aria-describedby={errors.name ? "contact-name-error" : undefined}
            {...register("name")}
          />
          {errors.name ? (
            <p
              id="contact-name-error"
              className="text-xs font-medium text-hp-error-text"
            >
              {errors.name.message}
            </p>
          ) : null}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="contact-email">Work email</Label>
          <Input
            id="contact-email"
            type="email"
            autoComplete="email"
            placeholder="jordan@company.com"
            className="min-h-11 md:min-h-10"
            aria-invalid={Boolean(errors.email)}
            aria-describedby={errors.email ? "contact-email-error" : undefined}
            {...register("email")}
          />
          {errors.email ? (
            <p
              id="contact-email-error"
              className="text-xs font-medium text-hp-error-text"
            >
              {errors.email.message}
            </p>
          ) : null}
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="contact-company">
          Organization <span className="text-muted-foreground">(optional)</span>
        </Label>
        <Input
          id="contact-company"
          type="text"
          autoComplete="organization"
          placeholder="Your company name"
          className="min-h-11 md:min-h-10"
          aria-invalid={Boolean(errors.company)}
          aria-describedby={
            errors.company ? "contact-company-error" : undefined
          }
          {...register("company")}
        />
        {errors.company ? (
          <p
            id="contact-company-error"
            className="text-xs font-medium text-hp-error-text"
          >
            {errors.company.message}
          </p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="contact-message">Message</Label>
        <Textarea
          id="contact-message"
          rows={5}
          placeholder="Tell us about your team, security review questions, or deployment setup."
          className="min-h-[120px] resize-y"
          aria-invalid={Boolean(errors.message)}
          aria-describedby={
            errors.message ? "contact-message-error" : undefined
          }
          {...register("message")}
        />
        {errors.message ? (
          <p
            id="contact-message-error"
            className="text-xs font-medium text-hp-error-text"
          >
            {errors.message.message}
          </p>
        ) : null}
      </div>

      <Button
        type="submit"
        variant="accent"
        disabled={isSubmitting}
        className="min-h-11 w-full sm:w-auto"
      >
        {isSubmitting ? (
          <>
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            Sending...
          </>
        ) : (
          <>
            <Send className="size-4" aria-hidden="true" />
            Send message
          </>
        )}
      </Button>
    </form>
  );
}
