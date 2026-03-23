"""
ocr.py
------
Core OCR module.  Accepts raw image bytes, preprocesses with OpenCV,
runs EasyOCR, and returns a structured result dict.
"""

import io
import time
import numpy as np
import cv2
import easyocr

# ── Initialise the reader once (expensive — ~2 s on first call) ───────────────
_reader = None

def get_reader() -> easyocr.Reader:
    global _reader
    if _reader is None:
        _reader = easyocr.Reader(["en"], gpu=False)
    return _reader


# ── Preprocessing ─────────────────────────────────────────────────────────────

def preprocess(image_bytes: bytes) -> np.ndarray:
    """
    Convert raw bytes → OpenCV image, then:
      1. Resize so the shorter side ≥ 600 px  (helps EasyOCR)
      2. Convert to grayscale
      3. Apply CLAHE for local contrast enhancement
      4. Otsu thresholding (binarise)
      5. Dilate slightly to reconnect broken strokes
    Returns the preprocessed single-channel uint8 array.
    """
    # Decode
    arr = np.frombuffer(image_bytes, dtype=np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError("Could not decode image. Make sure it is a valid JPG or PNG.")

    # Resize if too small
    h, w = img.shape[:2]
    min_side = 600
    if min(h, w) < min_side:
        scale = min_side / min(h, w)
        img = cv2.resize(img, (int(w * scale), int(h * scale)),
                         interpolation=cv2.INTER_CUBIC)

    # Grayscale
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)

    # CLAHE — improves contrast on uneven lighting
    clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
    gray = clahe.apply(gray)

    # Otsu thresholding
    _, thresh = cv2.threshold(gray, 0, 255,
                              cv2.THRESH_BINARY + cv2.THRESH_OTSU)

    # Gentle dilation to reconnect broken characters
    kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (2, 2))
    processed = cv2.dilate(thresh, kernel, iterations=1)

    return processed


# ── OCR ───────────────────────────────────────────────────────────────────────

CONFIDENCE_THRESHOLD = 0.30   # drop detections below this

def process_image(image_bytes: bytes) -> dict:
    """
    Full pipeline: preprocess → EasyOCR → structure results.

    Returns
    -------
    {
        "success": bool,
        "full_text": str,
        "detections": [
            {"text": str, "confidence": float, "bounding_box": [[x,y], ...]}
        ],
        "filtered_count": int,   # detections dropped below threshold
        "processing_time_ms": int
    }
    """
    start = time.perf_counter()

    processed = preprocess(image_bytes)
    reader = get_reader()

    # EasyOCR accepts a numpy array directly
    raw = reader.readtext(processed, detail=1, paragraph=False)

    detections = []
    filtered_count = 0

    for (bbox, text, conf) in raw:
        text = text.strip()
        if not text:
            continue
        if conf < CONFIDENCE_THRESHOLD:
            filtered_count += 1
            continue

        # Convert numpy floats to plain Python floats for JSON serialisation
        box = [[float(pt[0]), float(pt[1])] for pt in bbox]
        detections.append({
            "text": text,
            "confidence": round(float(conf), 4),
            "bounding_box": box
        })

    # Sort top-to-bottom, then left-to-right (reading order)
    detections.sort(key=lambda d: (d["bounding_box"][0][1], d["bounding_box"][0][0]))

    full_text = " ".join(d["text"] for d in detections)

    elapsed_ms = int((time.perf_counter() - start) * 1000)

    return {
        "success": True,
        "full_text": full_text,
        "detections": detections,
        "filtered_count": filtered_count,
        "processing_time_ms": elapsed_ms
    }