from fastapi import FastAPI


app = FastAPI(title="REPLACE_APP")


@app.get("REPLACE_HEALTH_PATH", tags=["operations"])
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/", tags=["demo"])
def root() -> dict[str, str]:
    return {"service": "REPLACE_APP", "status": "ready"}
