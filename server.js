const express = require("express");
const app = express();
const http = require("http").createServer(app);
const io = require("socket.io")(http);
const sqlite3 = require('sqlite3').verbose();

app.use(express.static("public"));

// ── SQLite Setup ──
const db = new sqlite3.Database('./studyroom.db', (err) => {
  if (err) {
    console.error(err.message);
  } else {
    console.log("SQLite database ready");
  }
});
db.run(`
  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT,
    message TEXT
  )
`);
console.log("SQLite database ready. (studyroom.db)");

// ── Pomodoro timer state (shared across all users) ──
let pomodoroState = { running: false, timeLeft: 25 * 60, mode: "study" };
let pomodoroInterval = null;

function startPomodoroInterval() {
  if (pomodoroInterval) return;
  pomodoroInterval = setInterval(() => {
    if (pomodoroState.running && pomodoroState.timeLeft > 0) {
      pomodoroState.timeLeft--;
      io.emit("pomodoroTick", pomodoroState);
    } else if (pomodoroState.timeLeft === 0) {
      pomodoroState.running = false;
      clearInterval(pomodoroInterval);
      pomodoroInterval = null;
      io.emit("pomodoroTick", pomodoroState);
      io.emit("message", { user: "System", text: "⏰ Pomodoro timer finished!", system: true });
    }
  }, 1000);
}

io.on("connection", (socket) => {
  console.log("User connected:", socket.id);

  // Send chat history
  const rows = db.prepare("SELECT username, message FROM messages ORDER BY id ASC").all();
  socket.emit("chat-history", rows);

  // Send current pomodoro state
  socket.emit("pomodoroTick", pomodoroState);

  // ── Chat ──
  socket.on("message", (data) => {
    if (!data.system) {
      db.prepare("INSERT INTO messages (username, message) VALUES (?, ?)").run(data.user, data.text);
    }
    io.emit("message", data);
  });

  // ── Typing indicator ──
  socket.on("typing", (data) => {
    socket.broadcast.emit("typing", data);
  });

  socket.on("stopTyping", (data) => {
    socket.broadcast.emit("stopTyping", data);
  });

  // ── Whiteboard: draw (broadcast to all including sender) ──
  socket.on("draw", (data) => {
    io.emit("draw", data);
  });

  // ── Whiteboard: undo ──
  socket.on("undo", (data) => {
    io.emit("undo", data);
  });

  // ── Whiteboard: clear ──
  socket.on("clear", (data) => {
    io.emit("clear", data);
  });

  // ── Raise Hand ──
  socket.on("raiseHand", (data) => {
    io.emit("raiseHand", data);
  });

  // ── Emoji Reaction ──
  socket.on("emoji", (data) => {
    io.emit("emoji", data);
  });

  // ── Pomodoro controls ──
  socket.on("pomodoroStart", () => {
    pomodoroState.running = true;
    startPomodoroInterval();
    io.emit("pomodoroTick", pomodoroState);
  });

  socket.on("pomodoroPause", () => {
    pomodoroState.running = false;
    clearInterval(pomodoroInterval);
    pomodoroInterval = null;
    io.emit("pomodoroTick", pomodoroState);
  });

  socket.on("pomodoroReset", (data) => {
    pomodoroState.running = false;
    pomodoroState.mode = data.mode || "study";
    pomodoroState.timeLeft = data.mode === "break" ? 5 * 60 : 25 * 60;
    clearInterval(pomodoroInterval);
    pomodoroInterval = null;
    io.emit("pomodoroTick", pomodoroState);
  });

  // ── Username registration ──
  socket.on("setUsername", (name) => {
    socket.username = name;
    broadcastParticipants();
  });

  socket.on("disconnect", () => {
    console.log("User disconnected:", socket.id);
    if (socket.username) {
      io.emit("message", { user: "System", text: socket.username + " left the room.", system: true });
    }
    broadcastParticipants();
  });
});

function broadcastParticipants() {
  const participants = [];
  for (const [, s] of io.sockets.sockets) {
    if (s.username) participants.push(s.username);
  }
  io.emit("participants", participants);
}

const PORT = process.env.PORT || 3000;
http.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
