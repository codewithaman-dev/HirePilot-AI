import { z } from "zod";

const publicEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.string().trim().optional().default(""),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().trim().optional().default(""),
  NEXT_PUBLIC_API_URL: z
    .string()
    .trim()
    .optional()
    .default("http://localhost:8000"),
});

const PLACEHOLDER_VALUES = new Set([
  "",
  "https://your-project-ref.supabase.co",
  "your-supabase-anon-key",
]);

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export interface PublicEnv {
  supabaseUrl: string;
  supabaseAnonKey: string;
  apiUrl: string;
  isSupabaseConfigured: boolean;
}

export function parsePublicEnv(
  raw: Record<string, string | undefined>
): PublicEnv {
  const parsed = publicEnvSchema.parse({
    NEXT_PUBLIC_SUPABASE_URL: raw.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: raw.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    NEXT_PUBLIC_API_URL: raw.NEXT_PUBLIC_API_URL || "http://localhost:8000",
  });

  const supabaseUrl = parsed.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = parsed.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const apiUrl = isValidHttpUrl(parsed.NEXT_PUBLIC_API_URL)
    ? parsed.NEXT_PUBLIC_API_URL.replace(/\/+$/, "")
    : "http://localhost:8000";

  const isSupabaseConfigured =
    !PLACEHOLDER_VALUES.has(supabaseUrl) &&
    !PLACEHOLDER_VALUES.has(supabaseAnonKey) &&
    isValidHttpUrl(supabaseUrl) &&
    supabaseAnonKey.length >= 20;

  return {
    supabaseUrl,
    supabaseAnonKey,
    apiUrl,
    isSupabaseConfigured,
  };
}

export const env: PublicEnv = parsePublicEnv({
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL,
});

export function isSupabaseConfigured(): boolean {
  return env.isSupabaseConfigured;
}
