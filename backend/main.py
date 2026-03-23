from fastapi import FastAPI, File, UploadFile, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
import uvicorn
import io
from ocr import process_image

app = FastAPI(
    title="EasyOCR ID Text Extractor API",
    description="Extract text from ID images using EasyOCR with OpenCV preprocessing.",
    version="1.0.0"
)

# ── CORS ──────────────────────────────────────────────────────────────────────
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],          # Lock this down in production
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── Routes ────────────────────────────────────────────────────────────────────

@app.get("/")
def root():
    return {"message": "EasyOCR ID Extractor API is running.", "docs": "/docs"}


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/extract-text")
async def extract_text(file: UploadFile = File(...)):
    """
    Upload a JPG or PNG image of an ID.
    Returns extracted text with confidence scores.
    """
    # ── Validate file type ────────────────────────────────────────────────────
    allowed = {"image/jpeg", "image/jpg", "image/png"}
    if file.content_type not in allowed:
        raise HTTPException(
            status_code=415,
            detail=f"Unsupported file type '{file.content_type}'. Use JPG or PNG."
        )

    # ── Read bytes ────────────────────────────────────────────────────────────
    contents = await file.read()
    if len(contents) == 0:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(contents) > 10 * 1024 * 1024:   # 10 MB limit
        raise HTTPException(status_code=413, detail="File exceeds 10 MB limit.")

    # ── Run OCR ───────────────────────────────────────────────────────────────
    try:
        result = process_image(contents)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"OCR processing error: {str(exc)}")

    return JSONResponse(content=result)


# ── Dev entry point ───────────────────────────────────────────────────────────
if __name__ == "__main__":
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)