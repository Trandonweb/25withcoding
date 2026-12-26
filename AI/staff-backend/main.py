from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI(
    title="WC AI STAFF",
    version="0.1.0",
    description="Independent backend foundation for the 25withcoding AI staff system.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "https://25withcoding.kr",
        "https://www.25withcoding.kr",
    ],
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.get("/")
async def root():
    return {
        "status": "online",
        "service": "WC AI STAFF",
        "version": app.version,
    }


@app.get("/health")
async def health():
    return {"status": "healthy"}
