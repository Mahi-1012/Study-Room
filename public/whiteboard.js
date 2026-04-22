// whiteboard.js — canvas drawing with undo, save, and real-time sync

const canvas = document.getElementById("board");
const ctx = canvas.getContext("2d");

let drawing = false;
let lastX = null;
let lastY = null;
let drawingStatusTimer = null;

// Undo history — stores snapshots of canvas as data URLs
const undoStack = [];
const MAX_UNDO = 20;

/* ── Save snapshot for undo ── */
function saveSnapshot() {
  if (undoStack.length >= MAX_UNDO) undoStack.shift();
  undoStack.push(canvas.toDataURL());
}

/* ── Helpers ── */
function getColor() { return document.getElementById("color-picker").value; }
function getBrushSize() { return parseInt(document.getElementById("brush-size").value, 10); }

function getPos(e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (e.clientX - rect.left) * (canvas.width / rect.width),
    y: (e.clientY - rect.top) * (canvas.height / rect.height),
  };
}

function drawLine(x0, y0, x1, y1, color, size) {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.strokeStyle = color;
  ctx.lineWidth = size;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.stroke();
}

function showDrawingStatus(label) {
  const status = document.getElementById("drawing-status");
  status.textContent = label + " is drawing...";
  clearTimeout(drawingStatusTimer);
  drawingStatusTimer = setTimeout(() => { status.textContent = ""; }, 1500);
}

/* ── Mouse Events ── */
canvas.addEventListener("mousedown", (e) => {
  drawing = true;
  const { x, y } = getPos(e);
  lastX = x; lastY = y;
  saveSnapshot(); // save before stroke begins
});

canvas.addEventListener("mouseup", () => { drawing = false; lastX = null; lastY = null; });
canvas.addEventListener("mouseleave", () => { drawing = false; lastX = null; lastY = null; });

canvas.addEventListener("mousemove", (e) => {
  if (!drawing) return;
  const { x, y } = getPos(e);
  const color = getColor();
  const size = getBrushSize();
  const user = window.username || "Someone";

  if (window.socket) {
    window.socket.emit("draw", { x0: lastX, y0: lastY, x1: x, y1: y, color, size, user });
  }
  lastX = x; lastY = y;
});

/* ── Touch Support ── */
canvas.addEventListener("touchstart", (e) => {
  e.preventDefault();
  const t = e.touches[0];
  canvas.dispatchEvent(new MouseEvent("mousedown", { clientX: t.clientX, clientY: t.clientY }));
}, { passive: false });

canvas.addEventListener("touchend", (e) => {
  e.preventDefault();
  canvas.dispatchEvent(new MouseEvent("mouseup"));
}, { passive: false });

canvas.addEventListener("touchmove", (e) => {
  e.preventDefault();
  const t = e.touches[0];
  canvas.dispatchEvent(new MouseEvent("mousemove", { clientX: t.clientX, clientY: t.clientY }));
}, { passive: false });

/* ── Keyboard Shortcut: Ctrl+Z ── */
document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === "z") {
    e.preventDefault();
    undoStroke();
  }
});

/* ── Undo ── */
function undoStroke() {
  if (undoStack.length === 0) return;
  const snapshot = undoStack.pop();
  const img = new Image();
  img.onload = () => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0);
  };
  img.src = snapshot;
  // Broadcast undo snapshot to others
  if (window.socket) {
    window.socket.emit("undo", { snapshot });
  }
}

/* ── Save Whiteboard as PNG ── */
function saveWhiteboard() {
  const link = document.createElement("a");
  link.download = "whiteboard.png";
  link.href = canvas.toDataURL("image/png");
  link.click();
}

/* ── Clear Board ── */
function clearBoard() {
  saveSnapshot();
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (window.socket) {
    window.socket.emit("clear", { user: window.username || "Someone" });
  }
}

/* ── Socket Events ── */
window.addEventListener("load", () => {
  const wait = setInterval(() => {
    if (window.socket) {
      clearInterval(wait);

      window.socket.on("draw", (data) => {
        drawLine(data.x0, data.y0, data.x1, data.y1, data.color, data.size);
        const label = data.user === (window.username || "") ? data.user + " (you)" : data.user;
        showDrawingStatus(label);
      });

      window.socket.on("undo", (data) => {
        const img = new Image();
        img.onload = () => {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0);
        };
        img.src = data.snapshot;
      });

      window.socket.on("clear", (data) => {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        const status = document.getElementById("drawing-status");
        status.textContent = (data && data.user ? data.user : "Someone") + " cleared the board.";
        setTimeout(() => { status.textContent = ""; }, 2000);
      });
    }
  }, 10);
});
