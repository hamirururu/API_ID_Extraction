/* ── Config ────────────────────────────────────────────────────────────── */
const API_BASE = "http://localhost:8000";
const ENDPOINT = `${API_BASE}/extract-text`;

/* ── DOM refs ──────────────────────────────────────────────────────────── */
const dropZone       = document.getElementById("dropZone");
const fileInput      = document.getElementById("fileInput");
const uploadSection  = document.getElementById("uploadSection");
const workspace      = document.getElementById("workspace");
const previewImg     = document.getElementById("previewImg");
const resetBtn       = document.getElementById("resetBtn");
const loader         = document.getElementById("loader");
const errorBox       = document.getElementById("errorBox");
const errorMsg       = document.getElementById("errorMsg");
const results        = document.getElementById("results");
const fullText       = document.getElementById("fullText");
const copyBtn        = document.getElementById("copyBtn");
const detectionCount = document.getElementById("detectionCount");
const processingTime = document.getElementById("processingTime");
const filteredCount  = document.getElementById("filteredCount");
const detectionsList = document.getElementById("detectionsList");
const apiExample     = document.getElementById("apiExample");

/* ── API example code (shown in footer) ────────────────────────────────── */
apiExample.textContent = `// ── Vanilla JS (fetch) ─────────────────────────────────────────
const form = new FormData();
form.append("file", imageFile);          // imageFile = File object

const res  = await fetch("${ENDPOINT}", { method: "POST", body: form });
const data = await res.json();

console.log(data.full_text);            // combined extracted text
console.log(data.detections);           // [{text, confidence, bounding_box}]

// ── Axios example ───────────────────────────────────────────────
// const { data } = await axios.post("${ENDPOINT}", form,
//   { headers: { "Content-Type": "multipart/form-data" } });

// ── Response shape ──────────────────────────────────────────────
// {
//   success: true,
//   full_text: "JOHN DOE 01 JAN 1990 ...",
//   detections: [
//     { text: "JOHN DOE", confidence: 0.9821, bounding_box: [[x,y],...] },
//     ...
//   ],
//   filtered_count: 2,       // low-confidence items dropped
//   processing_time_ms: 834
// }`;

/* ── File selection ─────────────────────────────────────────────────────── */
fileInput.addEventListener("change", e => {
  const file = e.target.files[0];
  if (file) handleFile(file);
});

dropZone.addEventListener("click",  ()   => fileInput.click());
dropZone.addEventListener("keydown", e   => { if (e.key === "Enter" || e.key === " ") fileInput.click(); });

dropZone.addEventListener("dragover",  e => { e.preventDefault(); dropZone.classList.add("drag-over"); });
dropZone.addEventListener("dragleave", () => dropZone.classList.remove("drag-over"));
dropZone.addEventListener("drop", e => {
  e.preventDefault();
  dropZone.classList.remove("drag-over");
  const file = e.dataTransfer.files[0];
  if (file) handleFile(file);
});

/* ── Reset ──────────────────────────────────────────────────────────────── */
resetBtn.addEventListener("click", resetUI);

function resetUI() {
  fileInput.value = "";
  workspace.hidden = true;
  uploadSection.hidden = false;
  previewImg.src = "";
  setResultState("idle");
}

/* ── Copy to clipboard ──────────────────────────────────────────────────── */
copyBtn.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(fullText.textContent);
    copyBtn.textContent = "✓ Copied";
    setTimeout(() => {
      copyBtn.innerHTML = `<svg viewBox="0 0 20 20" fill="none"><rect x="7" y="7" width="10" height="11" rx="1.5" stroke="currentColor" stroke-width="1.4"/><path d="M13 7V5.5A1.5 1.5 0 0 0 11.5 4h-7A1.5 1.5 0 0 0 3 5.5v8A1.5 1.5 0 0 0 4.5 15H6" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg> Copy`;
    }, 1800);
  } catch {
    copyBtn.textContent = "Failed";
  }
});

/* ── Main handler ───────────────────────────────────────────────────────── */
async function handleFile(file) {
  // Validate type
  if (!["image/jpeg", "image/jpg", "image/png"].includes(file.type)) {
    return showError("Please upload a JPG or PNG image.");
  }
  if (file.size > 10 * 1024 * 1024) {
    return showError("File is too large. Maximum size is 10 MB.");
  }

  // Show workspace, hide upload
  uploadSection.hidden = true;
  workspace.hidden = false;

  // Preview
  previewImg.src = URL.createObjectURL(file);

  // Call API
  setResultState("loading");
  try {
    const form = new FormData();
    form.append("file", file);

    const res = await fetch(ENDPOINT, { method: "POST", body: form });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || `Server error ${res.status}`);
    }

    const data = await res.json();
    renderResults(data);
  } catch (err) {
    setResultState("error");
    errorMsg.textContent = err.message || "An unknown error occurred.";
  }
}

/* ── Render results ─────────────────────────────────────────────────────── */
function renderResults(data) {
  setResultState("results");

  fullText.textContent = data.full_text || "(no text detected)";

  detectionCount.textContent = `${data.detections.length} detection${data.detections.length !== 1 ? "s" : ""}`;
  processingTime.textContent = `${data.processing_time_ms} ms`;
  filteredCount.textContent  = `${data.filtered_count} filtered`;

  detectionsList.innerHTML = "";

  if (data.detections.length === 0) {
    detectionsList.innerHTML = `<p style="font-size:0.75rem;color:var(--gray-4);padding:0.5rem 0;">No detections above confidence threshold.</p>`;
    return;
  }

  data.detections.forEach(det => {
    const pct  = Math.round(det.confidence * 100);
    const tier = pct >= 80 ? "high" : pct >= 50 ? "med" : "low";

    const row = document.createElement("div");
    row.className = "detection-row";
    row.innerHTML = `
      <span class="det-text">${escapeHTML(det.text)}</span>
      <span class="det-conf ${tier}">${pct}%</span>
    `;
    detectionsList.appendChild(row);
  });
}

/* ── State helpers ──────────────────────────────────────────────────────── */
function setResultState(state) {
  loader.hidden   = state !== "loading";
  errorBox.hidden = state !== "error";
  results.hidden  = state !== "results";
}

function showError(msg) {
  uploadSection.hidden = false;
  workspace.hidden = true;
  alert(msg);   // simple fallback; workspace isn't open yet
}

/* ── Utils ──────────────────────────────────────────────────────────────── */
function escapeHTML(str) {
  return str.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
}