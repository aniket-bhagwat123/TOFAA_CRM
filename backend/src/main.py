import os
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware

from src.api.router import api_router
from src.core import warmup
from src.core.selected_client import install_selected_client
from src.core.cache import install_cache_invalidation
from src.core.config import settings
from src.core.errors import register_error_handlers
from src.core.schema import ok
from src.core.supabase import get_service_client
from src.core.telemetry import install_telemetry
from src.modules.integrations import client_sync, connection, gifting_people
from src.modules.integrations.people_notice import install_people_notice
from src.modules.notifications import reminders


@asynccontextmanager
async def lifespan(_: FastAPI):
    if not os.environ.get("PYTEST_CURRENT_TEST"):  # tests must not open real connections
        warmup.start()
        connection.start()  # saved API key and address, before anything that calls Gifting OS
        client_sync.worker.start()
        reminders.start()
    yield


app = FastAPI(
    title=settings.PROJECT_NAME,
    openapi_url=None if settings.is_production else f"{settings.API_V1_STR}/openapi.json",
    docs_url=None if settings.is_production else f"{settings.API_V1_STR}/docs",
    redoc_url=None,
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_origin_regex=settings.BACKEND_CORS_ORIGIN_REGEX or None,  # e.g. every Vercel preview of the frontend
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_middleware(GZipMiddleware, minimum_size=1024)  # the board and lists are large JSON
install_cache_invalidation(app)
install_selected_client(app)
install_people_notice(app)
client_sync.install_client_sync(app)
install_telemetry(app)
register_error_handlers(app)


@app.middleware("http")
async def current_connection(request, call_next):
    """Every request works with the saved Gifting OS key and address."""
    if not os.environ.get("PYTEST_CURRENT_TEST"):
        await run_in_threadpool(connection.refresh_if_stale)
    return await call_next(request)


app.include_router(api_router, prefix=settings.API_V1_STR)
# People for TOFAA Gifting OS (server to server, API key): the CRM's own People endpoints, limited to one client
app.mount(f"{settings.API_V1_STR}/integrations/gifting", gifting_people.app)


@app.get("/health")
@app.get("/health/live")
def live():
    return ok({"status": "ok"})


@app.get("/health/ready")
def ready():
    try:
        get_service_client().table("profiles").select("id").limit(1).execute()
    except Exception:  # noqa: BLE001
        from fastapi.responses import JSONResponse

        return JSONResponse({"data": {"status": "unavailable"}, "message": "Database unreachable."}, status_code=503)
    return ok({"status": "ready"})
