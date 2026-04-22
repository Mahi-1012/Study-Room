// chat.js — chat, join/leave, raise hand, emoji, participants, pomodoro, typing

const socket = io();
window.socket = socket;

let username = "";
let typingTimer = null;

/* ── Join ── */
function join() {
  const nameInput = document.getElementById("name-input");
  const name = nameInput.value.trim();
  if (!name) { nameInput.focus(); return; }

  username = name;
  window.username = username;

  document.getElementById("join-screen").classList.add("hidden");
  document.getElementById("app").classList.remove("hidden");
  document.getElementById("user-badge").textContent = "👤 " + username;

  socket.emit("setUsername", username);
  socket.emit("message", { user: "System", text: username + " joined the room.", system: true });
  document.getElementById("msg-input").focus();
}

document.getElementById("name-input").addEventListener("keydown", (e) => {
  if (e.key === "Enter") join();
});

/* ── Leave ── */
function leaveRoom() {
  socket.emit("message", { user: "System", text: username + " left the room.", system: true });
  socket.disconnect();
  document.getElementById("app").classList.add("hidden");
  document.getElementById("join-screen").classList.remove("hidden");
  username = "";
  window.username = "";
  document.getElementById("name-input").value = "";
}

/* ── Send Message ── */
function sendMessage() {
  const msgInput = document.getElementById("msg-input");
  const text = msgInput.value.trim();
  if (!text || !username) return;
  socket.emit("message", { user: username, text });
  socket.emit("stopTyping", { user: username });
  msgInput.value = "";
  msgInput.focus();
}

document.getElementById("msg-input").addEventListener("keydown", (e) => {
  if (e.key === "Enter") { sendMessage(); return; }
  // Typing indicator
  socket.emit("typing", { user: username });
  clearTimeout(typingTimer);
  typingTimer = setTimeout(() => {
    socket.emit("stopTyping", { user: username });
  }, 1500);
});

/* ── Append message to chat ── */
function appendMessage(data) {
  const messages = document.getElementById("messages");
  const li = document.createElement("li");
  if (data.system) {
    li.classList.add("system-msg");
    li.textContent = data.text;
  } else {
    const userSpan = document.createElement("span");
    userSpan.classList.add("msg-user");
    userSpan.textContent = data.user + ": ";
    li.appendChild(userSpan);
    li.appendChild(document.createTextNode(data.text));
  }
  messages.appendChild(li);
  messages.scrollTop = messages.scrollHeight;
}

/* ── Chat history from DB ── */
socket.on("chat-history", (rows) => {
  rows.forEach((row) => appendMessage({ user: row.username, text: row.message }));
});

socket.on("message", (data) => appendMessage(data));

/* ── Typing Indicator ── */
const typingUsers = new Set();

socket.on("typing", (data) => {
  if (data.user === username) return;
  typingUsers.add(data.user);
  updateTypingIndicator();
});

socket.on("stopTyping", (data) => {
  typingUsers.delete(data.user);
  updateTypingIndicator();
});

function updateTypingIndicator() {
  const el = document.getElementById("typing-indicator");
  if (typingUsers.size === 0) {
    el.textContent = "";
  } else {
    const names = [...typingUsers].join(", ");
    el.textContent = names + (typingUsers.size === 1 ? " is typing..." : " are typing...");
  }
}

/* ── Raise Hand ── */
function raiseHand() {
  socket.emit("raiseHand", { user: username });
}

socket.on("raiseHand", (data) => {
  appendMessage({ user: "System", text: "✋ " + data.user + " raised their hand!", system: true });
  if (data.user === username) {
    const btn = document.getElementById("raise-hand-btn");
    btn.style.background = "#f39c12";
    setTimeout(() => { btn.style.background = ""; }, 3000);
  }
});

/* ── Emoji Reactions ── */
function toggleEmojiPanel() {
  document.getElementById("emoji-panel").classList.toggle("hidden");
}

function sendEmoji(emoji) {
  socket.emit("emoji", { user: username, emoji });
  document.getElementById("emoji-panel").classList.add("hidden");
}

socket.on("emoji", (data) => {
  const container = document.getElementById("emoji-reactions");
  const el = document.createElement("div");
  el.classList.add("floating-emoji");
  el.textContent = data.emoji;
  el.style.left = (10 + Math.random() * 80) + "%";
  container.appendChild(el);
  setTimeout(() => el.remove(), 2500);
});

/* ── Participants ── */
function toggleParticipants() {
  document.getElementById("participants-panel").classList.toggle("hidden");
}

socket.on("participants", (list) => {
  document.getElementById("participant-count").textContent = list.length;
  const ul = document.getElementById("participants-list");
  ul.innerHTML = "";
  list.forEach((name) => {
    const li = document.createElement("li");
    li.textContent = "👤 " + name + (name === username ? " (you)" : "");
    ul.appendChild(li);
  });
});

/* ── Pomodoro Timer ── */
function startPomodoro() {
  socket.emit("pomodoroStart");
}

function pausePomodoro() {
  socket.emit("pomodoroPause");
}

function resetPomodoro(mode) {
  socket.emit("pomodoroReset", { mode });
  document.getElementById("btn-study").classList.toggle("active", mode === "study");
  document.getElementById("btn-break").classList.toggle("active", mode === "break");
}

socket.on("pomodoroTick", (state) => {
  const mins = String(Math.floor(state.timeLeft / 60)).padStart(2, "0");
  const secs = String(state.timeLeft % 60).padStart(2, "0");
  document.getElementById("pomodoro-display").textContent = mins + ":" + secs;
});
