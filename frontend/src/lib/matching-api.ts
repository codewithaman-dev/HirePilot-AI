import { ApiError, apiRequest } from "@/lib/api";
import { env } from "@/lib/env";
import {
  DEFAULT_SCORING_WEIGHTS,
  SCORING_WEIGHT_KEYS,
  SCORING_WEIGHT_LABELS,
  candidateMatchItemSchema,
  matchListResponseSchema,
  matchRunRequestSchema,
  matchRunResponseSchema,
  normalizeScoringWeights,
  type CandidateMatchItem,
  type MatchListResponse,
  type MatchRunRequest,
  type MatchRunResponse,
  type RubricComponentScore,
  type ScoringWeightKey,
  type ScoringWeights,
} from "@/lib/phase4-types";
import { createClient } from "@/lib/supabase/client";

export type MatchSortBy = "overall_score" | "matched_at";
export type MatchSortOrder = "asc" | "desc";
export type MatchExportFormat = "csv" | "json";

export interface MatchFilterParams {
  minScore?: number | null;
  skill?: string;
  search?: string;
  sortBy?: MatchSortBy;
  sortOrder?: MatchSortOrder;
}

export interface GetJobMatchesParams extends MatchFilterParams {
  organizationId?: string;
  accessToken?: string;
  signal?: AbortSignal;
}

export type ScoringWeightPercentages = Record<ScoringWeightKey, number>;

export const MAX_COMPARISON_CANDIDATES = 3;
export const MIN_COMPARISON_CANDIDATES = 2;

export const matchingQueryKeys = {
  all: ["matching"] as const,
  jobLists: () => ["matching", "job"] as const,
  jobMatches: (
    organizationId: string | undefined,
    jobId: string,
    filters: MatchFilterParams = {}
  ) =>
    ["matching", "job", organizationId ?? "no-org", jobId, filters] as const,
  detail: (organizationId: string | undefined, matchId: string) =>
    ["matching", "detail", organizationId ?? "no-org", matchId] as const,
};

export function buildMatchesQueryString(
  params: MatchFilterParams & { format?: MatchExportFormat }
): string {
  const searchParams = new URLSearchParams();

  if (params.format) {
    searchParams.set("format", params.format);
  }

  if (
    typeof params.minScore === "number" &&
    Number.isFinite(params.minScore) &&
    params.minScore > 0
  ) {
    const clamped = Math.min(100, Math.max(0, params.minScore));
    searchParams.set("min_score", String(clamped));
  }

  const skill = params.skill?.trim();
  if (skill) {
    searchParams.set("skill", skill);
  }

  const search = params.search?.trim();
  if (search) {
    searchParams.set("search", search);
  }

  if (params.sortBy) {
    searchParams.set("sort_by", params.sortBy);
  }

  if (params.sortOrder) {
    searchParams.set("sort_order", params.sortOrder);
  }

  return searchParams.toString();
}

export function getJobMatches(
  jobId: string,
  params: GetJobMatchesParams = {}
): Promise<MatchListResponse> {
  const qs = buildMatchesQueryString({
    minScore: params.minScore,
    skill: params.skill,
    search: params.search,
    sortBy: params.sortBy,
    sortOrder: params.sortOrder,
  });
  const path = qs
    ? `/api/v1/matching/jobs/${encodeURIComponent(jobId)}?${qs}`
    : `/api/v1/matching/jobs/${encodeURIComponent(jobId)}`;

  return apiRequest(path, {
    schema: matchListResponseSchema,
    requireAuth: true,
    organizationId: params.organizationId,
    accessToken: params.accessToken,
    signal: params.signal,
  });
}

export function runJobMatching(
  jobId: string,
  payload: MatchRunRequest = { refresh: true },
  organizationId?: string,
  options?: { accessToken?: string; signal?: AbortSignal }
): Promise<MatchRunResponse> {
  const validated = matchRunRequestSchema.parse({
    ...payload,
    weights: payload.weights
      ? normalizeScoringWeights(payload.weights)
      : payload.weights,
  });

  return apiRequest(`/api/v1/matching/jobs/${encodeURIComponent(jobId)}/run`, {
    method: "POST",
    body: validated,
    schema: matchRunResponseSchema,
    requireAuth: true,
    organizationId,
    accessToken: options?.accessToken,
    signal: options?.signal,
  });
}

export function getMatchDetail(
  matchId: string,
  organizationId?: string,
  options?: { accessToken?: string; signal?: AbortSignal }
): Promise<CandidateMatchItem> {
  return apiRequest(`/api/v1/matching/${encodeURIComponent(matchId)}`, {
    schema: candidateMatchItemSchema,
    requireAuth: true,
    organizationId,
    accessToken: options?.accessToken,
    signal: options?.signal,
  });
}

async function resolveExportToken(explicitToken?: string): Promise<string | null> {
  if (explicitToken) return explicitToken;
  if (typeof window === "undefined") return null;
  const supabase = createClient();
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

function parseDownloadFilename(
  contentDisposition: string | null,
  fallback: string
): string {
  if (!contentDisposition) return fallback;
  const match = /filename="?([^";\n]+)"?/i.exec(contentDisposition);
  return match?.[1]?.trim() || fallback;
}

export interface ExportMatchesResult {
  filename: string;
  contentType: string;
  blob: Blob;
}

export async function exportJobMatches(
  jobId: string,
  format: MatchExportFormat,
  filters: MatchFilterParams = {},
  options?: {
    organizationId?: string;
    accessToken?: string;
    signal?: AbortSignal;
    triggerDownload?: boolean;
  }
): Promise<ExportMatchesResult> {
  const token = await resolveExportToken(options?.accessToken);
  if (!token) {
    throw new ApiError({
      status: 401,
      code: "unauthenticated",
      message: "Sign in to export organization match results.",
    });
  }

  const headers = new Headers();
  headers.set("Authorization", `Bearer ${token}`);
  headers.set(
    "Accept",
    format === "json" ? "application/json" : "text/csv, application/json"
  );
  if (options?.organizationId) {
    headers.set("X-Organization-Id", options.organizationId);
  }

  const qs = buildMatchesQueryString({
    ...filters,
    format,
  });
  const url = `${env.apiUrl}/api/v1/matching/jobs/${encodeURIComponent(
    jobId
  )}/export?${qs}`;

  let response: Response;
  try {
    response = await fetch(url, {
      method: "GET",
      headers,
      signal: options?.signal,
    });
  } catch (error) {
    throw new ApiError({
      status: 0,
      code: "network_error",
      message:
        error instanceof Error
          ? `Unable to export matches (${error.message})`
          : "Unable to export matches.",
    });
  }

  if (!response.ok) {
    let message = `Export failed with status ${response.status}`;
    try {
      const errJson = (await response.json()) as {
        detail?: string;
        error?: { message?: string };
      };
      message = errJson.error?.message || errJson.detail || message;
    } catch {
      // Ignore parse failure on error body.
    }
    throw new ApiError({
      status: response.status,
      code: `http_${response.status}`,
      message,
      requestId: response.headers.get("X-Request-ID") ?? undefined,
    });
  }

  const blob = await response.blob();
  const contentType =
    response.headers.get("content-type") ??
    (format === "json" ? "application/json" : "text/csv");
  const fallbackName = `job-${jobId}-matches.${format}`;
  const filename = parseDownloadFilename(
    response.headers.get("content-disposition"),
    fallbackName
  );

  const shouldTrigger = options?.triggerDownload ?? typeof window !== "undefined";
  if (
    shouldTrigger &&
    typeof window !== "undefined" &&
    typeof document !== "undefined" &&
    typeof URL.createObjectURL === "function"
  ) {
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(objectUrl);
  }

  return { filename, contentType, blob };
}

export function toWeightPercentages(
  weights?: Partial<ScoringWeights> | null
): ScoringWeightPercentages {
  const source = weights ?? DEFAULT_SCORING_WEIGHTS;
  const result = {} as ScoringWeightPercentages;
  for (const key of SCORING_WEIGHT_KEYS) {
    const numeric = Number(source[key] ?? DEFAULT_SCORING_WEIGHTS[key]);
    result[key] = Number.isFinite(numeric)
      ? Math.round(Math.max(0, numeric) * 1000) / 10
      : Math.round(DEFAULT_SCORING_WEIGHTS[key] * 1000) / 10;
  }
  return result;
}

export function getWeightPercentagesTotal(
  percentages: Partial<Record<ScoringWeightKey, number>>
): number {
  let sum = 0;
  for (const key of SCORING_WEIGHT_KEYS) {
    const val = Number(percentages[key] ?? 0);
    if (Number.isFinite(val) && val > 0) {
      sum += val;
    }
  }
  return Math.round(sum * 10) / 10;
}

export function toNormalizedScoringWeights(
  percentages: Partial<Record<ScoringWeightKey, number>>
): ScoringWeights {
  return normalizeScoringWeights(percentages);
}

export function filterAndSortMatches(
  matches: ReadonlyArray<CandidateMatchItem>,
  filters: MatchFilterParams = {}
): CandidateMatchItem[] {
  const minScore =
    typeof filters.minScore === "number" && Number.isFinite(filters.minScore)
      ? filters.minScore
      : null;
  const skillQuery = filters.skill?.trim().toLowerCase() ?? "";
  const searchQuery = filters.search?.trim().toLowerCase() ?? "";
  const sortBy = filters.sortBy ?? "overall_score";
  const sortOrder = filters.sortOrder ?? "desc";

  const filtered = matches.filter((match) => {
    if (minScore !== null && match.overall_score < minScore) {
      return false;
    }

    if (skillQuery) {
      const skillPool = [
        ...match.required_skills_matched,
        ...match.preferred_skills_matched,
      ];
      const hasSkill = skillPool.some((item) =>
        item.toLowerCase().includes(skillQuery)
      );
      if (!hasSkill) return false;
    }

    if (searchQuery) {
      const searchable = [
        match.candidate_name ?? "",
        match.candidate_title ?? "",
        match.candidate_email ?? "",
        match.candidate_location ?? "",
        match.explanation,
        ...match.required_skills_matched,
        ...match.preferred_skills_matched,
        ...match.strengths,
        ...match.gaps,
      ]
        .join(" ")
        .toLowerCase();
      if (!searchable.includes(searchQuery)) return false;
    }

    return true;
  });

  return [...filtered].sort((a, b) => {
    let diff = 0;
    if (sortBy === "matched_at") {
      const timeA = a.matched_at ? new Date(a.matched_at).getTime() : 0;
      const timeB = b.matched_at ? new Date(b.matched_at).getTime() : 0;
      diff = timeA - timeB;
    } else {
      diff = a.overall_score - b.overall_score;
    }

    if (diff !== 0) {
      return sortOrder === "asc" ? diff : -diff;
    }
    const scoreTie = b.overall_score - a.overall_score;
    if (scoreTie !== 0) return scoreTie;
    return (a.candidate_name ?? "").localeCompare(b.candidate_name ?? "");
  });
}

export function toggleComparisonSelection(
  selectedIds: ReadonlyArray<string>,
  candidateId: string,
  maxCount: number = MAX_COMPARISON_CANDIDATES
): { nextIds: string[]; limitReached: boolean } {
  if (selectedIds.includes(candidateId)) {
    return {
      nextIds: selectedIds.filter((id) => id !== candidateId),
      limitReached: false,
    };
  }
  if (selectedIds.length >= maxCount) {
    return {
      nextIds: [...selectedIds],
      limitReached: true,
    };
  }
  return {
    nextIds: [...selectedIds, candidateId],
    limitReached: false,
  };
}

export interface ComparisonRubricRow {
  criterion: ScoringWeightKey;
  label: string;
  highestRawScore: number | null;
  cells: Record<
    string,
    {
      rawScore: number | null;
      weightedPoints: number | null;
      weight: number | null;
      rationale: string;
    }
  >;
}

export type SkillComparisonStatus = "matched" | "missing" | "not_listed";

export interface ComparisonSkillRow {
  skill: string;
  statuses: Record<string, SkillComparisonStatus>;
}

export interface CandidateComparisonData {
  candidates: CandidateMatchItem[];
  rubricRows: ComparisonRubricRow[];
  requiredSkillsMatrix: ComparisonSkillRow[];
  preferredSkillsMatrix: ComparisonSkillRow[];
}

function indexBreakdownByCriterion(
  breakdown: ReadonlyArray<RubricComponentScore>
): Map<string, RubricComponentScore> {
  const map = new Map<string, RubricComponentScore>();
  for (const item of breakdown) {
    map.set(item.criterion, item);
  }
  return map;
}

export function buildCandidateComparisonData(
  candidates: ReadonlyArray<CandidateMatchItem>
): CandidateComparisonData {
  const selected = candidates.slice(0, MAX_COMPARISON_CANDIDATES);
  const breakdownsByCandidate = new Map<
    string,
    Map<string, RubricComponentScore>
  >();
  for (const candidate of selected) {
    breakdownsByCandidate.set(
      candidate.candidate_id,
      indexBreakdownByCriterion(candidate.rubric_breakdown)
    );
  }

  const rubricRows: ComparisonRubricRow[] = SCORING_WEIGHT_KEYS.map(
    (criterion) => {
      const cells: ComparisonRubricRow["cells"] = {};
      let highestRawScore: number | null = null;

      for (const candidate of selected) {
        const entry = breakdownsByCandidate
          .get(candidate.candidate_id)
          ?.get(criterion);
        const rawScore = entry ? entry.raw_score : null;
        if (
          rawScore !== null &&
          (highestRawScore === null || rawScore > highestRawScore)
        ) {
          highestRawScore = rawScore;
        }
        cells[candidate.candidate_id] = {
          rawScore,
          weightedPoints: entry ? entry.weighted_points : null,
          weight: entry ? entry.weight : null,
          rationale: entry?.rationale ?? "",
        };
      }

      return {
        criterion,
        label: SCORING_WEIGHT_LABELS[criterion],
        highestRawScore,
        cells,
      };
    }
  );

  const requiredSkillSet = new Map<string, string>();
  const preferredSkillSet = new Map<string, string>();

  for (const candidate of selected) {
    for (const skill of [
      ...candidate.required_skills_matched,
      ...candidate.missing_required_skills,
    ]) {
      const key = skill.toLowerCase();
      if (!requiredSkillSet.has(key)) requiredSkillSet.set(key, skill);
    }
    for (const skill of candidate.preferred_skills_matched) {
      const key = skill.toLowerCase();
      if (!preferredSkillSet.has(key)) preferredSkillSet.set(key, skill);
    }
  }

  const requiredSkillsMatrix: ComparisonSkillRow[] = Array.from(
    requiredSkillSet.entries()
  ).map(([lowerSkill, displaySkill]) => {
    const statuses: Record<string, SkillComparisonStatus> = {};
    for (const candidate of selected) {
      const matched = candidate.required_skills_matched.some(
        (s) => s.toLowerCase() === lowerSkill
      );
      const missing = candidate.missing_required_skills.some(
        (s) => s.toLowerCase() === lowerSkill
      );
      statuses[candidate.candidate_id] = matched
        ? "matched"
        : missing
          ? "missing"
          : "not_listed";
    }
    return { skill: displaySkill, statuses };
  });

  const preferredSkillsMatrix: ComparisonSkillRow[] = Array.from(
    preferredSkillSet.entries()
  ).map(([lowerSkill, displaySkill]) => {
    const statuses: Record<string, SkillComparisonStatus> = {};
    for (const candidate of selected) {
      const matched = candidate.preferred_skills_matched.some(
        (s) => s.toLowerCase() === lowerSkill
      );
      statuses[candidate.candidate_id] = matched ? "matched" : "not_listed";
    }
    return { skill: displaySkill, statuses };
  });

  return {
    candidates: selected,
    rubricRows,
    requiredSkillsMatrix,
    preferredSkillsMatrix,
  };
}

export function formatMatchedAt(iso: string | null | undefined): string {
  if (!iso) return "Not yet matched";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Not yet matched";
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function getScoreTone(score: number): "high" | "medium" | "low" {
  if (score >= 80) return "high";
  if (score >= 60) return "medium";
  return "low";
}
