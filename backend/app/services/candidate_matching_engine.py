"""Deterministic, reproducible, evidence-backed candidate-to-job matching engine."""

from __future__ import annotations

from collections import Counter
import math
import re
from typing import Any
from uuid import UUID

from pydantic import ValidationError

from app.schemas.jobs import ScoringWeights
from app.schemas.matching import (
    EvidenceCitation,
    MatchComputationResult,
    RubricComponentScore,
)

SCORING_VERSION = "v1.0"
MODEL_VERSION = "deterministic-rubric-v1.0"
DEFAULT_WEIGHTS = ScoringWeights()

_SKILL_SYNONYM_GROUPS: tuple[tuple[str, ...], ...] = (
    ("postgresql", "postgres", "pgsql"),
    ("typescript", "ts"),
    ("javascript", "js", "ecmascript"),
    ("kubernetes", "k8s"),
    ("python", "py", "python3"),
    ("node.js", "nodejs", "node"),
    ("react", "reactjs", "react.js"),
    ("next.js", "nextjs", "next"),
    ("vue.js", "vuejs", "vue"),
    ("fastapi", "fast api"),
    ("aws", "amazon web services"),
    ("gcp", "google cloud", "google cloud platform"),
    ("azure", "microsoft azure"),
    ("terraform", "tf"),
    ("ci/cd", "cicd", "ci cd"),
    ("machine learning", "ml"),
    ("natural language processing", "nlp"),
    ("go", "golang"),
    ("c#", "csharp"),
    ("c++", "cpp"),
    ("sql", "structured query language"),
)

_ALIAS_TO_CANONICAL: dict[str, str] = {}
_CANONICAL_TO_ALIASES: dict[str, tuple[str, ...]] = {}
for _group in _SKILL_SYNONYM_GROUPS:
    _canonical = _group[0]
    _CANONICAL_TO_ALIASES[_canonical] = _group
    for _alias in _group:
        _ALIAS_TO_CANONICAL[_alias] = _canonical

_STOPWORDS: frozenset[str] = frozenset(
    {
        "a",
        "ability",
        "am",
        "an",
        "and",
        "are",
        "as",
        "at",
        "be",
        "been",
        "being",
        "build",
        "building",
        "built",
        "by",
        "company",
        "degree",
        "design",
        "designed",
        "did",
        "do",
        "does",
        "equivalent",
        "experience",
        "for",
        "from",
        "has",
        "have",
        "he",
        "her",
        "here",
        "his",
        "i",
        "in",
        "including",
        "is",
        "it",
        "its",
        "junior",
        "lead",
        "leading",
        "led",
        "manage",
        "managed",
        "me",
        "my",
        "of",
        "on",
        "or",
        "our",
        "responsible",
        "role",
        "senior",
        "she",
        "skills",
        "staff",
        "strong",
        "systems",
        "team",
        "that",
        "the",
        "their",
        "there",
        "they",
        "this",
        "to",
        "using",
        "was",
        "we",
        "were",
        "with",
        "will",
        "work",
        "working",
        "year",
        "years",
        "you",
        "your",
    }
)

_PROTECTED_LINE_RE = re.compile(
    r"(?:"
    r"\b(?:date\s+of\s+birth|dob|birthdate|sexual\s+orientation|marital\s+status|"
    r"national\s+origin|citizenship|veteran\s+status|disability(?:\s+status)?|"
    r"political\s+affiliation)\b\s*[:=-]?\s*[^\n,;]*"
    r"|\b(?:age|gender|sex|race|ethnicity|religion|nationality)\b\s*[:=-]\s*[^\n,;]*"
    r")",
    re.IGNORECASE,
)

_PROTECTED_WORD_RE = re.compile(
    r"(?:"
    r"\b\d{1,3}\s*[-]?\s*(?:year|yr)s?[- ]old\b"
    r"|\bborn\s+in\s+(?:19|20)\d{2}\b"
    r"|\bu\.?\s*s\.?\s+citizens?\b"
    r"|\bwheelchair\s+user\b"
    r"|\b(?:male|female|non-?binary|woman|man|caucasian|hispanic|latino|latina|black|white|asian|"
    r"christian|muslim|jewish|hindu|buddhist|married|single|divorced|widowed|veteran)\b"
    r")",
    re.IGNORECASE,
)

_DEGREE_LEVEL_PATTERNS: tuple[tuple[int, re.Pattern[str]], ...] = (
    (4, re.compile(r"\b(?:ph\.?\s*d|doctorate|doctoral)\b", re.IGNORECASE)),
    (3, re.compile(r"\b(?:master(?:'s)?|m\.?\s*s\.?|m\.?\s*sc\.?|m\.?\s*eng\.?|mba)\b", re.IGNORECASE)),
    (2, re.compile(r"\b(?:bachelor(?:'s)?|b\.?\s*s\.?|b\.?\s*a\.?|b\.?\s*sc\.?|b\.?\s*eng\.?|b\.?\s*tech)\b", re.IGNORECASE)),
    (1, re.compile(r"\b(?:associate(?:'s)?|diploma|bootcamp|certificate)\b", re.IGNORECASE)),
)

_TOKEN_RE = re.compile(r"[a-z0-9]+(?:[+#./-][a-z0-9]+)*[+#]*")


def _get_field(obj: Any, key: str, default: Any = None) -> Any:
    if isinstance(obj, dict):
        return obj.get(key, default)
    return getattr(obj, key, default)


def _as_uuid(value: Any) -> UUID | None:
    if value is None or value == "":
        return None
    if isinstance(value, UUID):
        return value
    try:
        return UUID(str(value))
    except (TypeError, ValueError):
        return None


def _as_float(value: Any) -> float | None:
    if value is None or value == "":
        return None
    try:
        num = float(value)
    except (TypeError, ValueError):
        return None
    return num if math.isfinite(num) else None


def _as_str_list(value: Any) -> list[str]:
    if not value:
        return []
    if isinstance(value, str):
        cleaned = value.strip()
        return [cleaned] if cleaned else []
    result: list[str] = []
    for item in value:
        if item is None:
            continue
        text = str(item).strip()
        if text:
            result.append(text)
    return result


def _as_dict_list(value: Any) -> list[dict[str, Any]]:
    if not isinstance(value, list):
        return []
    items: list[dict[str, Any]] = []
    for entry in value:
        if isinstance(entry, dict):
            items.append(entry)
        elif hasattr(entry, "model_dump"):
            items.append(entry.model_dump())
    return items


def _strip_protected_text(text: str) -> str:
    if not text:
        return ""
    cleaned = _PROTECTED_LINE_RE.sub(" ", text)
    cleaned = _PROTECTED_WORD_RE.sub(" ", cleaned)
    return re.sub(r"\s+", " ", cleaned).strip()


def _canonical_skill(skill: str) -> str:
    normalized = re.sub(r"\s+", " ", skill.strip().lower())
    return _ALIAS_TO_CANONICAL.get(normalized, normalized)


def _skill_variants(skill: str) -> tuple[str, ...]:
    normalized = re.sub(r"\s+", " ", skill.strip().lower())
    canonical = _canonical_skill(normalized)
    aliases = _CANONICAL_TO_ALIASES.get(canonical, (canonical,))
    variants: list[str] = [normalized]
    for alias in aliases:
        if alias not in variants:
            variants.append(alias)
    return tuple(variants)


def _build_boundary_pattern(term: str) -> re.Pattern[str]:
    escaped = re.escape(term)
    return re.compile(
        rf"(?<![A-Za-z0-9_+#.])(?:{escaped})(?![A-Za-z0-9_+#]|\.[A-Za-z0-9_])",
        re.IGNORECASE,
    )


def _extract_snippet(text: str, term: str, max_len: int = 180) -> str:
    pattern = _build_boundary_pattern(term)
    match = pattern.search(text)
    if not match:
        return text[:max_len].strip()
    start = max(0, match.start() - 60)
    end = min(len(text), match.end() + 90)
    snippet = text[start:end].strip()
    if start > 0:
        snippet = "..." + snippet
    if end < len(text):
        snippet = snippet + "..."
    return snippet


def _tokenize(text: str) -> list[str]:
    cleaned = _strip_protected_text(text).lower()
    tokens: list[str] = []
    for raw in _TOKEN_RE.findall(cleaned):
        canonical = _ALIAS_TO_CANONICAL.get(raw, raw)
        if canonical in _STOPWORDS or len(canonical) < 2 and canonical not in {"r", "c"}:
            continue
        tokens.append(canonical)
    return tokens


def _cosine_similarity(text_a: str, text_b: str) -> float:
    tokens_a = _tokenize(text_a)
    tokens_b = _tokenize(text_b)
    if not tokens_a or not tokens_b:
        return 0.0
    counts_a = Counter(tokens_a)
    counts_b = Counter(tokens_b)
    common = sorted(set(counts_a.keys()) & set(counts_b.keys()))
    if not common:
        return 0.0
    dot = sum(counts_a[t] * counts_b[t] for t in common)
    norm_a = math.sqrt(sum(v * v for v in counts_a.values()))
    norm_b = math.sqrt(sum(v * v for v in counts_b.values()))
    if norm_a == 0.0 or norm_b == 0.0:
        return 0.0
    return max(0.0, min(1.0, dot / (norm_a * norm_b)))


def _resolve_weights(job: Any, explicit_weights: ScoringWeights | dict[str, Any] | None) -> ScoringWeights:
    if explicit_weights is not None:
        if isinstance(explicit_weights, ScoringWeights):
            return explicit_weights
        return ScoringWeights.model_validate(explicit_weights)

    job_weights = _get_field(job, "scoring_weights")
    if isinstance(job_weights, ScoringWeights):
        return job_weights
    if isinstance(job_weights, dict) and job_weights:
        try:
            return ScoringWeights.model_validate(job_weights)
        except ValidationError:
            return DEFAULT_WEIGHTS
    return DEFAULT_WEIGHTS


def _find_skill_evidence(
    skill_label: str,
    *,
    criterion: str,
    candidate_skills: list[str],
    projects: list[dict[str, Any]],
    work_history: list[dict[str, Any]],
    certifications: list[dict[str, Any]],
    sanitized_resume_text: str,
    resume_source: str,
) -> EvidenceCitation | None:
    variants = _skill_variants(skill_label)
    variant_set = set(variants)
    patterns = [_build_boundary_pattern(v) for v in variants]

    # 1. Exact/canonical match in candidate.skills
    for cand_skill in candidate_skills:
        if _canonical_skill(cand_skill) in {_canonical_skill(skill_label)} or cand_skill.strip().lower() in variant_set:
            return EvidenceCitation(
                source="candidate.skills",
                snippet=f"Listed skill: {cand_skill}",
                criterion=criterion,
            )

    # 2. Project technologies & descriptions
    for proj in projects:
        proj_name = str(proj.get("name") or "Project").strip()
        for tech in _as_str_list(proj.get("technologies")):
            if _canonical_skill(tech) == _canonical_skill(skill_label):
                return EvidenceCitation(
                    source="candidate.projects",
                    snippet=f"{proj_name}: technology '{tech}'",
                    criterion=criterion,
                )
        proj_text = _strip_protected_text(str(proj.get("description") or ""))
        for variant, pattern in zip(variants, patterns):
            if proj_text and pattern.search(proj_text):
                return EvidenceCitation(
                    source="candidate.projects",
                    snippet=f"{proj_name}: {_extract_snippet(proj_text, variant)}",
                    criterion=criterion,
                )

    # 3. Work history title, summary, highlights
    for role in work_history:
        role_label = " at ".join(
            part for part in [str(role.get("title") or "").strip(), str(role.get("company") or "").strip()] if part
        ) or "Work experience"
        role_text = _strip_protected_text(
            " ".join(
                [
                    str(role.get("title") or ""),
                    str(role.get("summary") or ""),
                    *_as_str_list(role.get("highlights")),
                ]
            )
        )
        for variant, pattern in zip(variants, patterns):
            if role_text and pattern.search(role_text):
                return EvidenceCitation(
                    source="candidate.work_history",
                    snippet=f"{role_label}: {_extract_snippet(role_text, variant)}",
                    criterion=criterion,
                )

    # 4. Certifications
    for cert in certifications:
        cert_name = str(cert.get("name") or "").strip()
        for variant, pattern in zip(variants, patterns):
            if cert_name and pattern.search(cert_name):
                return EvidenceCitation(
                    source="candidate.certifications",
                    snippet=f"Certification: {cert_name}",
                    criterion=criterion,
                )

    # 5. Sanitized raw resume text
    if sanitized_resume_text:
        for variant, pattern in zip(variants, patterns):
            if pattern.search(sanitized_resume_text):
                return EvidenceCitation(
                    source=resume_source,
                    snippet=_extract_snippet(sanitized_resume_text, variant),
                    criterion=criterion,
                )

    return None


def _max_degree_level(texts: list[str]) -> int:
    highest = 0
    for text in texts:
        for level, pattern in _DEGREE_LEVEL_PATTERNS:
            if pattern.search(text):
                highest = max(highest, level)
    return highest


def score_candidate_against_job(
    job: Any,
    candidate: Any,
    *,
    resume_text: str = "",
    resume_id: UUID | str | None = None,
    weights: ScoringWeights | dict[str, Any] | None = None,
) -> MatchComputationResult:
    """Deterministically score a candidate against a job across the 6-factor weighted rubric."""
    resolved_weights = _resolve_weights(job, weights)
    job_id = _as_uuid(_get_field(job, "id"))
    candidate_id = _as_uuid(_get_field(candidate, "id"))

    req_json = _get_field(job, "requirements_json")
    req_json = req_json if isinstance(req_json, dict) else {}

    job_title = str(_get_field(job, "title") or "").strip()
    job_dept = str(_get_field(job, "department") or "").strip()
    job_desc = _strip_protected_text(str(_get_field(job, "description_text") or ""))
    required_skills = _as_str_list(_get_field(job, "required_skills") or req_json.get("required_skills"))
    preferred_skills = _as_str_list(_get_field(job, "preferred_skills") or req_json.get("preferred_skills"))
    min_exp = _as_float(_get_field(job, "minimum_experience"))
    if min_exp is None:
        min_exp = _as_float(req_json.get("minimum_experience"))
    education_reqs = _as_str_list(
        _get_field(job, "education_requirements") or req_json.get("education_requirements")
    )
    responsibilities = _as_str_list(
        _get_field(job, "responsibilities") or req_json.get("responsibilities")
    )

    cand_title = _strip_protected_text(str(_get_field(candidate, "current_title") or ""))
    cand_summary = _strip_protected_text(str(_get_field(candidate, "summary") or ""))
    cand_skills = _as_str_list(_get_field(candidate, "skills"))
    cand_years = _as_float(_get_field(candidate, "years_experience"))
    work_history = _as_dict_list(_get_field(candidate, "work_history") or _get_field(candidate, "work_experience"))
    projects = _as_dict_list(_get_field(candidate, "projects"))
    education = _as_dict_list(_get_field(candidate, "education"))
    certifications = _as_dict_list(_get_field(candidate, "certifications"))

    sanitized_resume = _strip_protected_text(resume_text)
    resume_source = f"resume:{resume_id}" if resume_id else "resume.raw_text"

    citations: list[EvidenceCitation] = []
    strengths: list[str] = []
    gaps: list[str] = []
    data_limitations: list[str] = []

    if not sanitized_resume:
        data_limitations.append("No resume text provided; evaluation relied on structured candidate profile only.")

    # 1. Required Skills
    req_matched: list[str] = []
    req_missing: list[str] = []
    if required_skills:
        for skill in required_skills:
            ev = _find_skill_evidence(
                skill,
                criterion="required_skills",
                candidate_skills=cand_skills,
                projects=projects,
                work_history=work_history,
                certifications=certifications,
                sanitized_resume_text=sanitized_resume,
                resume_source=resume_source,
            )
            if ev is not None:
                req_matched.append(skill)
                citations.append(ev)
            else:
                req_missing.append(skill)
        req_raw = round((len(req_matched) / len(required_skills)) * 100.0, 2)
        req_rationale = (
            f"Matched {len(req_matched)} of {len(required_skills)} required skills"
            + (f" ({', '.join(req_matched)})." if req_matched else ".")
        )
        if req_matched:
            strengths.append(f"Matched {len(req_matched)}/{len(required_skills)} required skills: {', '.join(req_matched[:6])}.")
        if req_missing:
            gaps.append(f"Missing required skills: {', '.join(req_missing[:6])}.")
    else:
        req_raw = None  # Handled after checking overall candidate evidence
        req_rationale = "No required skills specified on job."
        data_limitations.append("Job has no required skills listed.")

    # 2. Relevant Experience
    experience_evidence: list[str] = []
    derived_years = cand_years
    if derived_years is None:
        total_months = sum(
            int(m)
            for item in work_history
            if (m := _as_float(item.get("duration_months"))) is not None and m > 0
        )
        if total_months > 0:
            derived_years = round(total_months / 12.0, 1)

    if cand_years is not None:
        experience_evidence.append(f"Documented years_experience: {cand_years:.1f} years")
    elif derived_years is not None:
        experience_evidence.append(f"Summed work history duration: {derived_years:.1f} years")

    job_role_tokens = set(_tokenize(" ".join([job_title, job_dept, *responsibilities, *required_skills])))
    best_role_snippet = ""
    best_role_overlap = -1
    for role in work_history:
        role_title = _strip_protected_text(str(role.get("title") or "").strip())
        company = _strip_protected_text(str(role.get("company") or "").strip())
        start = str(role.get("start_date") or "").strip()
        end = str(role.get("end_date") or ("Present" if role.get("is_current") else "")).strip()
        months = role.get("duration_months")
        parts = [p for p in [role_title, company] if p]
        label = " at ".join(parts) if parts else "Role"
        dates = " - ".join(d for d in [start, end] if d)
        suffix_parts = [p for p in [dates, f"{months} mos" if months else ""] if p]
        if suffix_parts and len(experience_evidence) < 6:
            experience_evidence.append(f"{label} ({', '.join(suffix_parts)})")
        elif len(experience_evidence) < 6 and parts:
            experience_evidence.append(label)

        entry_tokens = set(_tokenize(" ".join([role_title, str(role.get("summary") or ""), *_as_str_list(role.get("highlights"))])))
        overlap_count = len(job_role_tokens & entry_tokens) if job_role_tokens else 0
        if overlap_count > best_role_overlap and parts:
            best_role_overlap = overlap_count
            best_role_snippet = " - ".join(parts)

    cand_role_text = " ".join(
        [
            cand_title,
            cand_summary,
            *[
                " ".join([str(r.get("title") or ""), str(r.get("summary") or ""), *_as_str_list(r.get("highlights"))])
                for r in work_history
            ],
        ]
    )
    cand_role_tokens = set(_tokenize(cand_role_text))
    role_overlap_ratio = (
        len(job_role_tokens & cand_role_tokens) / len(job_role_tokens)
        if job_role_tokens and cand_role_tokens
        else 0.0
    )
    skill_signal_ratio = (
        len(req_matched) / len(required_skills) if required_skills else 0.0
    )
    relevance_component = min(1.0, max(role_overlap_ratio * 2.0, skill_signal_ratio * 0.7))

    if min_exp is not None and min_exp > 0:
        if derived_years is None:
            exp_raw = round(min(25.0, relevance_component * 25.0), 2) if work_history else 0.0
            exp_rationale = (
                f"Candidate years_experience is missing against {min_exp:.1f} years target; "
                "no experience years were fabricated."
            )
            gaps.append(f"Missing documented years of experience (job targets {min_exp:.1f}+ years).")
            data_limitations.append("Candidate years_experience is missing or unverified.")
        else:
            years_ratio = min(1.0, derived_years / min_exp)
            # Gate tenure points by domain/role relevance so unrelated careers do not score 70/100.
            years_credit = years_ratio * (10.0 + (60.0 * relevance_component))
            exp_raw = round(years_credit + (relevance_component * 30.0), 2)
            exp_rationale = (
                f"{derived_years:.1f} years documented vs {min_exp:.1f} years required; "
                f"role/domain alignment {round(relevance_component * 100)}%."
            )
            if derived_years >= min_exp and relevance_component >= 0.25:
                strengths.append(f"Meets experience target ({derived_years:.1f} yrs vs {min_exp:.1f} yrs required).")
            elif derived_years >= min_exp:
                gaps.append(
                    f"Has {derived_years:.1f} total years of experience, but limited alignment with target role domain."
                )
            else:
                gaps.append(f"Below target experience ({derived_years:.1f} yrs vs {min_exp:.1f} yrs required).")
    elif min_exp is not None and min_exp == 0.0:
        if derived_years is not None or work_history:
            exp_raw = round(50.0 + (relevance_component * 50.0), 2) if relevance_component > 0 else 20.0
            exp_rationale = "Job requires 0.0+ years (entry level); scored on relevant work history."
        else:
            exp_raw = 0.0
            exp_rationale = "Job allows 0.0+ years; no candidate work history documented."
    else:
        if derived_years is not None or work_history:
            exp_raw = round(relevance_component * 100.0, 2)
            exp_rationale = "Job specifies no minimum experience; scored on documented role/domain alignment."
        else:
            exp_raw = 0.0
            exp_rationale = "No documented work experience found on candidate profile."
            gaps.append("No documented work experience found.")

    if best_role_snippet:
        citations.append(
            EvidenceCitation(
                source="candidate.work_history",
                snippet=best_role_snippet[:180],
                criterion="relevant_experience",
            )
        )

    # 3. Project Evidence
    job_tech_tokens = set(_tokenize(" ".join([*required_skills, *preferred_skills, *responsibilities])))
    proj_overlap = 0.0
    if projects:
        best_proj: dict[str, Any] = projects[0]
        best_proj_overlap = -1.0
        proj_texts: list[str] = []
        for proj in projects:
            proj_name = _strip_protected_text(str(proj.get("name") or "Project").strip())
            proj_desc = _strip_protected_text(str(proj.get("description") or ""))
            proj_techs = _as_str_list(proj.get("technologies"))
            combined_proj = " ".join([proj_name, proj_desc, *proj_techs])
            proj_texts.append(combined_proj)
            p_tokens = set(_tokenize(combined_proj))
            p_ratio = len(job_tech_tokens & p_tokens) / len(job_tech_tokens) if job_tech_tokens else 0.0
            if p_ratio > best_proj_overlap:
                best_proj_overlap = p_ratio
                best_proj = proj

        proj_tokens = set(_tokenize(" ".join(proj_texts)))
        proj_overlap = len(job_tech_tokens & proj_tokens) / len(job_tech_tokens) if job_tech_tokens else 0.0
        if proj_overlap > 0:
            proj_raw = round(min(100.0, 15.0 + (min(1.0, proj_overlap * 1.6) * 85.0)), 2)
        else:
            proj_raw = 5.0 if job_tech_tokens else 0.0
        proj_rationale = f"{len(projects)} documented project(s) with {round(min(1.0, proj_overlap * 1.6) * 100)}% target stack alignment."
        proj_snippet = _strip_protected_text(
            f"{best_proj.get('name') or 'Project'}: {', '.join(_as_str_list(best_proj.get('technologies'))[:5]) or str(best_proj.get('description') or '')[:120]}"
        )
        citations.append(
            EvidenceCitation(
                source="candidate.projects",
                snippet=proj_snippet.strip(": "),
                criterion="project_evidence",
            )
        )
        if proj_raw >= 60.0:
            strengths.append(f"Relevant technical project evidence ({_strip_protected_text(str(best_proj.get('name') or 'documented project'))}).")
        elif proj_overlap == 0.0:
            gaps.append("Documented projects do not show alignment with target technical requirements.")
    else:
        highlight_text = " ".join(
            [
                *_as_str_list([h for r in work_history for h in _as_str_list(r.get("highlights"))]),
                sanitized_resume,
            ]
        )
        highlight_tokens = set(_tokenize(highlight_text))
        overlap = len(job_tech_tokens & highlight_tokens) / len(job_tech_tokens) if job_tech_tokens and highlight_tokens else 0.0
        if overlap > 0:
            proj_raw = round(min(40.0, overlap * 40.0), 2)
            proj_rationale = "No dedicated project entries; partial credit from technical deliverables in experience/resume."
            matched_terms = sorted(job_tech_tokens & highlight_tokens)[:4]
            citations.append(
                EvidenceCitation(
                    source="candidate.work_history" if work_history else resume_source,
                    snippet=f"Technical deliverable terms matched: {', '.join(matched_terms)}",
                    criterion="project_evidence",
                )
            )
        else:
            proj_raw = 0.0
            proj_rationale = "No documented project evidence found."
            gaps.append("No documented technical project evidence.")

    # 4. Education
    cand_edu_texts = [
        _strip_protected_text(
            " ".join(
                [
                    str(e.get("degree") or ""),
                    str(e.get("field_of_study") or ""),
                    str(e.get("institution") or ""),
                ]
            ).strip()
        )
        for e in education
    ]
    cand_edu_texts = [t for t in cand_edu_texts if t]
    cand_cert_texts = [_strip_protected_text(str(c.get("name") or "").strip()) for c in certifications]
    cand_cert_texts = [t for t in cand_cert_texts if t]
    all_edu_texts = [t for t in [*cand_edu_texts, *cand_cert_texts] if t]

    if education_reqs:
        if not all_edu_texts:
            edu_raw = 0.0
            edu_rationale = "No education or certification records documented against job education requirements."
            gaps.append("Missing education evidence for stated job requirements.")
        else:
            req_level = _max_degree_level(education_reqs)
            cand_level = _max_degree_level(cand_edu_texts)
            req_edu_tokens = set(_tokenize(" ".join(education_reqs)))
            # Measure field-of-study relevance excluding degree title boilerplate
            field_req_tokens = {
                tok
                for tok in req_edu_tokens
                if not any(pat.search(tok) for _, pat in _DEGREE_LEVEL_PATTERNS)
            }
            cand_edu_tokens = set(_tokenize(" ".join(all_edu_texts)))
            if field_req_tokens:
                field_overlap = len(field_req_tokens & cand_edu_tokens) / len(field_req_tokens)
            elif req_edu_tokens:
                field_overlap = len(req_edu_tokens & cand_edu_tokens) / len(req_edu_tokens)
            else:
                field_overlap = 0.5

            if req_level == 0:
                base_level = 50.0 if cand_edu_texts else 25.0
            elif cand_level >= req_level:
                base_level = 60.0
            elif cand_level > 0:
                base_level = (cand_level / req_level) * 60.0
            else:
                base_level = 15.0

            # Gate degree-level points when a specific field is required and the degree is unrelated.
            field_gate = (0.35 + 0.65 * min(1.0, field_overlap * 1.5)) if field_req_tokens else 1.0
            edu_raw = round(min(100.0, (base_level * field_gate) + min(1.0, field_overlap * 1.5) * 40.0), 2)
            edu_rationale = f"Evaluated {len(education)} education record(s) and {len(certifications)} certification(s) against job education requirements."

            best_edu_snippet = ""
            best_edu_overlap = -1
            for edu_str in cand_edu_texts:
                e_ov = len(req_edu_tokens & set(_tokenize(edu_str)))
                if e_ov > best_edu_overlap:
                    best_edu_overlap = e_ov
                    best_edu_snippet = edu_str
            if best_edu_snippet:
                citations.append(
                    EvidenceCitation(
                        source="candidate.education",
                        snippet=best_edu_snippet[:180],
                        criterion="education",
                    )
                )
            elif cand_cert_texts:
                citations.append(
                    EvidenceCitation(
                        source="candidate.certifications",
                        snippet=cand_cert_texts[0][:180],
                        criterion="education",
                    )
                )
    else:
        if all_edu_texts:
            edu_raw = 80.0
            edu_rationale = "Job specifies no formal education requirements; candidate has documented education/certifications."
            citations.append(
                EvidenceCitation(
                    source="candidate.education" if cand_edu_texts else "candidate.certifications",
                    snippet=(cand_edu_texts[0] if cand_edu_texts else cand_cert_texts[0])[:180],
                    criterion="education",
                )
            )
        else:
            edu_raw = None
            edu_rationale = "Job specifies no formal education requirements and candidate lists none."

    # 5. Preferred Skills
    pref_matched: list[str] = []
    if preferred_skills:
        for skill in preferred_skills:
            ev = _find_skill_evidence(
                skill,
                criterion="preferred_skills",
                candidate_skills=cand_skills,
                projects=projects,
                work_history=work_history,
                certifications=certifications,
                sanitized_resume_text=sanitized_resume,
                resume_source=resume_source,
            )
            if ev is not None:
                pref_matched.append(skill)
                citations.append(ev)
        pref_raw = round((len(pref_matched) / len(preferred_skills)) * 100.0, 2)
        pref_rationale = (
            f"Matched {len(pref_matched)} of {len(preferred_skills)} preferred skills"
            + (f" ({', '.join(pref_matched)})." if pref_matched else ".")
        )
        if pref_matched:
            strengths.append(f"Matched preferred skills: {', '.join(pref_matched[:5])}.")
    else:
        pref_raw = None
        pref_rationale = "No preferred skills specified on job."

    # Resolve neutral baselines ONLY if candidate actually has some profile/resume evidence
    has_any_candidate_evidence = any(
        [
            bool(cand_skills),
            bool(work_history),
            bool(projects),
            bool(all_edu_texts),
            bool(cand_summary),
            bool(sanitized_resume),
        ]
    )
    if req_raw is None:
        req_raw = 50.0 if has_any_candidate_evidence else 0.0
    if edu_raw is None:
        edu_raw = 50.0 if has_any_candidate_evidence else 0.0
    if pref_raw is None:
        pref_raw = 50.0 if has_any_candidate_evidence else 0.0

    # 6. Deterministic Token Cosine Semantic Similarity (including projects, avoiding double counting)
    job_corpus = " ".join(
        [
            job_title,
            job_dept,
            job_desc,
            *required_skills,
            *preferred_skills,
            *responsibilities,
            *education_reqs,
        ]
    )
    proj_corpus_parts = [
        " ".join(
            [
                str(p.get("name") or ""),
                str(p.get("description") or ""),
                *_as_str_list(p.get("technologies")),
            ]
        )
        for p in projects
    ]
    cand_corpus_parts = [
        *cand_skills,
        *proj_corpus_parts,
        *all_edu_texts,
    ]
    if sanitized_resume:
        cand_corpus_parts.append(sanitized_resume)
    else:
        cand_corpus_parts.extend([cand_title, cand_summary, cand_role_text])
    cand_corpus = " ".join(cand_corpus_parts)

    sem_sim = round(_cosine_similarity(job_corpus, cand_corpus), 4)
    sem_raw = round(sem_sim * 100.0, 2)
    sem_rationale = f"Deterministic token cosine similarity is {sem_sim:.4f} across job and candidate evidence."

    # Build rubric breakdown and overall score
    raw_components: list[tuple[str, float, float, str]] = [
        ("required_skills", resolved_weights.required_skills, req_raw, req_rationale),
        ("relevant_experience", resolved_weights.relevant_experience, exp_raw, exp_rationale),
        ("project_evidence", resolved_weights.project_evidence, proj_raw, proj_rationale),
        ("education", resolved_weights.education, edu_raw, edu_rationale),
        ("preferred_skills", resolved_weights.preferred_skills, pref_raw, pref_rationale),
        ("semantic_similarity", resolved_weights.semantic_similarity, sem_raw, sem_rationale),
    ]

    rubric_breakdown = [
        RubricComponentScore(
            criterion=criterion,
            weight=weight,
            raw_score=raw_score,
            weighted_points=round(raw_score * weight, 2),
            rationale=rationale,
        )
        for criterion, weight, raw_score, rationale in raw_components
    ]

    overall_score = round(
        min(100.0, max(0.0, sum(item.weighted_points for item in rubric_breakdown))),
        2,
    )

    explanation_parts = [
        f"Overall rubric alignment score: {overall_score:.2f}/100 ({SCORING_VERSION}).",
    ]
    if required_skills:
        explanation_parts.append(
            f"Required skills: {len(req_matched)}/{len(required_skills)} matched"
            + (f"; missing {', '.join(req_missing)}." if req_missing else ".")
        )
    if min_exp is not None and min_exp > 0:
        if derived_years is not None:
            explanation_parts.append(
                f"Experience: {derived_years:.1f} years documented vs {min_exp:.1f} years target."
            )
        else:
            explanation_parts.append(
                f"Experience: years of experience not documented (target {min_exp:.1f} years)."
            )
    if strengths:
        explanation_parts.append(f"Key strengths: {strengths[0]}")
    if gaps:
        explanation_parts.append(f"Primary gap: {gaps[0]}")

    limitations_base = (
        f"This score measures deterministic rubric evidence alignment ({SCORING_VERSION}), "
        "not hiring probability or future job performance. Recruiters and hiring managers "
        "remain solely responsible for reviewing source evidence and making hiring decisions."
    )
    if data_limitations:
        limitations = f"{limitations_base} Data notes: {' '.join(data_limitations)}"
    else:
        limitations = limitations_base

    # Deduplicate first, then cap per criterion so non-skill criteria are never evicted by 25+ skills.
    deduped_by_criterion: dict[str, list[EvidenceCitation]] = {}
    seen_citations: set[tuple[str, str, str]] = set()
    for citation in citations:
        key = (citation.source, citation.snippet, citation.criterion)
        if key not in seen_citations:
            seen_citations.add(key)
            deduped_by_criterion.setdefault(citation.criterion, []).append(citation)

    per_criterion_caps = {
        "required_skills": 12,
        "preferred_skills": 6,
        "relevant_experience": 3,
        "project_evidence": 3,
        "education": 3,
    }
    deduped_citations: list[EvidenceCitation] = []
    for crit in (
        "required_skills",
        "relevant_experience",
        "project_evidence",
        "education",
        "preferred_skills",
    ):
        cap = per_criterion_caps.get(crit, 5)
        deduped_citations.extend(deduped_by_criterion.get(crit, [])[:cap])
    deduped_citations = deduped_citations[:25]

    return MatchComputationResult(
        job_id=job_id,
        candidate_id=candidate_id,
        overall_score=overall_score,
        scoring_version=SCORING_VERSION,
        model_version=MODEL_VERSION,
        required_skills_matched=req_matched,
        missing_required_skills=req_missing,
        preferred_skills_matched=pref_matched,
        experience_evidence=experience_evidence,
        strengths=strengths,
        gaps=gaps,
        explanation=" ".join(explanation_parts),
        limitations=limitations,
        evidence_citations=deduped_citations,
        rubric_breakdown=rubric_breakdown,
        semantic_similarity=sem_sim,
        weights_snapshot=resolved_weights,
    )


__all__ = [
    "DEFAULT_WEIGHTS",
    "MODEL_VERSION",
    "SCORING_VERSION",
    "score_candidate_against_job",
]
