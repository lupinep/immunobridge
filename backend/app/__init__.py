"""ImmunoBridge API: bidirectional clinical translation for immunization campaigns."""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from . import config
from .database import init_db
from .routers import auth, metrics, phrases, system, translate, voices

log = logging.getLogger("immunobridge")


def create_app() -> FastAPI:
    config.AUDIO_DIR.mkdir(parents=True, exist_ok=True)

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        count = init_db()
        log.info(
            "ImmunoBridge ready · %s phrases · Groq %s · ElevenLabs %s",
            count,
            "on" if config.groq_ready() else "off",
            "on" if config.elevenlabs_ready() else "off",
        )
        yield

    app = FastAPI(
        title="ImmunoBridge API",
        description="Bidirectional clinical translation for immunization campaigns",
        version="2.1.0",
        lifespan=lifespan,
        # Do not publish the API map on a live server.
        docs_url=None if config.PRODUCTION else "/docs",
        redoc_url=None,
        openapi_url=None if config.PRODUCTION else "/openapi.json",
    )
    if config.CORS_ORIGINS:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=config.CORS_ORIGINS,
            allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
            allow_headers=["Authorization", "Content-Type"],
        )

    @app.middleware("http")
    async def security_headers(request: Request, call_next):
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "no-referrer")
        if request.url.path.startswith("/api/"):
            response.headers.setdefault("Cache-Control", "no-store")  # never cache patient-facing API data
        return response
    app.mount("/static", StaticFiles(directory=config.STATIC_DIR), name="static")

    for module in (system, auth, translate, phrases, metrics, voices):
        app.include_router(module.router)
    return app
