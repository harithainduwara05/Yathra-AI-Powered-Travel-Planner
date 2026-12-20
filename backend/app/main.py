from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import get_settings
from .database import Base, engine
from .routers import auth, chat, places, profile, trips


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Creates tables on startup. Switch to Alembic migrations once the schema grows.
    Base.metadata.create_all(bind=engine)
    yield


app = FastAPI(title="YATHRA API", version="0.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=get_settings().cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(profile.router)
app.include_router(trips.router)
app.include_router(places.router)
app.include_router(chat.router)


@app.get("/api/health")
def health():
    return {"status": "ok"}
