from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.database import AsyncSessionLocal, engine, Base
from app.api.routes.repos import router as repos_router
from app.api.routes.parser import router as parser_router
from app.api.routes.graph import router as graph_router
from app.api.routes.analytics import router as analytics_router
from app.api.routes.timeline import router as timeline_router
from app.graph.client import neo4j_client
from app.config import settings
from app.services.repo_service import repo_service


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Create tables (dev convenience — use Alembic in production)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    # Reset any repos stuck in CLONING from a previous crash
    async with AsyncSessionLocal() as db:
        count = await repo_service.reset_stuck_repos(db)
        if count:
            print(f"[startup] Reset {count} stuck repo(s) to PENDING")

    # Connect to Neo4j
    await neo4j_client.connect(settings.neo4j_uri, settings.neo4j_user, settings.neo4j_password)

    yield

    await neo4j_client.close()
    await engine.dispose()


app = FastAPI(title="Living Code Map API", version="0.1.0", lifespan=lifespan)

app.include_router(repos_router, prefix="/api/v1")
app.include_router(parser_router, prefix="/api/v1")
app.include_router(graph_router, prefix="/api/v1")
app.include_router(analytics_router, prefix="/api/v1")
app.include_router(timeline_router, prefix="/api/v1")


@app.get("/health")
async def health():
    return {"status": "ok"}
