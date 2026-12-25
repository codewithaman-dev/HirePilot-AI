"""API v1 router aggregation."""

from fastapi import APIRouter

from app.api.v1.routes import (
    admin,
    agent,
    approvals,
    assistant,
    audit,
    auth,
    candidates,
    contact,
    dashboard,
    evaluations,
    health,
    integrations,
    interviews,
    jobs,
    matching,
    rag,
    resumes,
    settings,
)

api_v1_router = APIRouter(prefix="/api/v1")
api_v1_router.include_router(health.router)
api_v1_router.include_router(contact.router)
api_v1_router.include_router(auth.router)
api_v1_router.include_router(dashboard.router)
api_v1_router.include_router(audit.router)
api_v1_router.include_router(settings.router)
api_v1_router.include_router(integrations.router)
api_v1_router.include_router(resumes.router)
api_v1_router.include_router(candidates.router)
api_v1_router.include_router(jobs.router)
api_v1_router.include_router(matching.router)
api_v1_router.include_router(rag.router)
api_v1_router.include_router(assistant.router)
api_v1_router.include_router(agent.router)
api_v1_router.include_router(approvals.router)
api_v1_router.include_router(interviews.router)
api_v1_router.include_router(evaluations.router)
api_v1_router.include_router(admin.router)
