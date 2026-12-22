from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from .config import get_settings
from .database import Base, engine
from .routers import auth, bookings, chat, partners, places, profile, trips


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
app.include_router(partners.router)
app.include_router(bookings.router)

# Partner photos. Only files re-encoded by /api/partners/images are ever written here.
get_settings().upload_path.mkdir(parents=True, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=get_settings().upload_path), name="uploads")


@app.get("/api/health")
def health():
    return {"status": "ok"}
