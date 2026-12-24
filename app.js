const HOUR_STEPS = {
  h1: [
    { name: "Single-Rule Ingestion", mins: 15 },
    { name: "Mechanical Drilling (20 Qs)", mins: 20 },
    { name: "Forced Production (10 Sentences)", mins: 15 },
    { name: "AI Audit & JSON Push", mins: 10 }
  ],
  h2: [
    { name: "Auto-Chunked Dictation (Locked)", mins: 20 },
    { name: "Uninterrupted Re-Listen", mins: 10 },
    { name: "Diff-Checker Autopsy & Notes", mins: 20 },
    { name: "Phrase JSON Push (7-8 phrases)", mins: 10 }
  ],
  h3: [
    { name: "AI Mini-Lesson (4 conn + 6 collocations)", mins: 10 },
    { name: "English-to-French Constraint Drill (8 Qs)", mins: 20 },
    { name: "AI Line-by-Line Review", mins: 10 },
    { name: "Title-Only Timed Write (Green Window)", mins: 20 }
  ],
  h4: [
    { name: "French Input (Article / 3m Video)", mins: 10 },
    { name: "Mini Cheat Sheet (5-7 words + 3 conn)", mins: 5 },
    { name: "Quick 3-Bullet Outline", mins: 3 },
    { name: "Attempt 1 (Record)", mins: 3 },
    { name: "Self-Listen", mins: 4 },
    { name: "AI Audio Upgrade", mins: 5 },
    { name: "TTS Shadow (2x) + Out-Loud (3x)", mins: 15 },
    { name: "Reset (Hide AI Text)", mins: 1 },
    { name: "Attempt 2 (Record from Memory)", mins: 4 },
    { name: "Final AI Check", mins: 5 },
    { name: "Phrase JSON Push (3 phrases)", mins: 5 },
    { name: "Cold-Start Task 3 Pressure Drill", mins: 30 }
  ],
  h5: [
    { name: "Vocalized JSON Flashcards (Out Loud)", mins: 20 },
    { name: "Auditory Imprinting (Read H3 + H2)", mins: 15 },
    { name: "Error Log & 5-Point Clearance Check", mins: 10 }
  ]
};

const CLEARANCE_ITEMS = [
  "Hour 1: Scored ≥ 85% (17/20) on drills AND wrote 10 original sentences.",
  "Hour 2: Completed 20m locked dictation, ran diff-checker, pushed 7–8 phrases to JSON.",
  "Hour 3: Completed 8 constraint sentences AND finished timed write inside GREEN word window.",
  "Hour 4: Completed Attempts 1 & 2, TTS shadowing, AND 30m Cold-Start Task 3 drill.",
  "Hour 5: Cleared 100% of due JSON flashcards OUT LOUD and logged top 3 errors."
];

let phaseData = [];
let currentDayId = localStorage.getItem("tcf_current_day") || "D01";
let timerInterval = null;
let timerSeconds = 900;
let activeStepKey = null;
let chunkInterval = null;
let transcriptLocked = true;
let flashcards = JSON.parse(localStorage.getItem("tcf_flashcards") || "[]");
let fcIndex = 0;

// Web Audio Chime
function playChime() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    gain.gain.setValueAtTime(0.2, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.8);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.8);
  } catch (e) {}
}

// Load phase1_data.json
async function init() {
  try {
    const res = await fetch("phase1_data.json");
    phaseData = await res.json();
  } catch (e) {
    alert("Could not load phase1_data.json. Make sure you are running via GitHub Pages or a local server.");
    return;
  }
  const sel = document.getElementById("daySelect");
  phaseData.forEach(d => {
    const opt = document.createElement("option");
    opt.value = d.day;
    opt.textContent = `${d.day} — ${d.unit}`;
    sel.appendChild(opt);
  });
  sel.value = currentDayId;
  sel.addEventListener("change", () => {
    currentDayId = sel.value;
    localStorage.setItem("tcf_current_day", currentDayId);
    renderDay();
  });

  setupTabs();
  setupTimer();
  setupHour2();
  setupHour3();
  setupHour4();
  setupFlashcards();
  setupBackup();
  renderDay();
}

function getDayState(dayId) {
  return JSON.parse(localStorage.getItem(`tcf_state_${dayId}`) || "{}");
}
function saveDayState(dayId, patch) {
  const st = Object.assign(getDayState(dayId), patch);
  localStorage.setItem(`tcf_state_${dayId}`, JSON.stringify(st));
}

function renderDay() {
  const d = phaseData.find(x => x.day === currentDayId) || phaseData[0];
  const st = getDayState(d.day);

  document.getElementById("anchorUnit").textContent = `${d.day} | ${d.unit}`;
  document.getElementById("anchorGrammar").textContent = d.grammar_rule;

  const connEl = document.getElementById("anchorConnectors");
  connEl.innerHTML = d.connectors.map(c => `<span class="pill">${c}</span>`).join("");

  document.getElementById("h1Vocab").innerHTML = d.vocab.map(v => `<span class="pill">${v}</span>`).join("");
  document.getElementById("h1Notes").value = st.h1Notes || "";
  document.getElementById("h2AudioSource").textContent = d.audio_source;
  document.getElementById("h2Dictation").value = st.h2Dictation || "";
  document.getElementById("h2Transcript").value = st.h2Transcript || "";

  document.getElementById("h3PromptBox").textContent = `${d.writing_task.type} (${d.writing_task.min_words}–${d.writing_task.max_words} words): ${d.writing_task.prompt}`;
  const modeVal = `${d.writing_task.min_words}-${d.writing_task.max_words}`;
  const wcMode = document.getElementById("wcMode");
  if ([...wcMode.options].some(o => o.value === modeVal)) wcMode.value = modeVal;
  document.getElementById("h3Editor").value = st.h3Editor || "";
  updateWordCount();

  document.getElementById("h4Topic").textContent = d.speaking_topic;
  document.getElementById("h4ColdPrompt").textContent = d.cold_start_prompt;
  document.getElementById("h4TtsText").value = st.h4TtsText || "";
  document.getElementById("h5ErrorLog").value = st.h5ErrorLog || "";

  // Render Steps
  Object.keys(HOUR_STEPS).forEach(h => {
    const ul = document.getElementById(`steps-${h}`);
    ul.innerHTML = "";
    HOUR_STEPS[h].forEach((step, idx) => {
      const key = `${h}_${idx}`;
      const li = document.createElement("li");
      li.className = "step-item" + (st.doneSteps && st.doneSteps[key] ? " done" : "");
      li.innerHTML = `<span><strong>${step.mins}m</strong> — ${step.name}</span><span class="badge">${st.doneSteps && st.doneSteps[key] ? "DONE" : "LOAD"}</span>`;
      li.addEventListener("click", () => {
        loadTimerStep(step.name, step.mins, key);
        document.querySelectorAll(".step-item").forEach(el => el.classList.remove("active"));
        li.classList.add("active");
      });
      ul.appendChild(li);
    });
  });

  // Render 5-Point Clearance
  const cBox = document.getElementById("clearanceChecks");
  cBox.innerHTML = "";
  const checks = st.checks || [false, false, false, false, false];
  CLEARANCE_ITEMS.forEach((label, idx) => {
    const row = document.createElement("label");
    row.className = "check-row";
    row.innerHTML = `<input type="checkbox" ${checks[idx] ? "checked" : ""} /> <span>${label}</span>`;
    row.querySelector("input").addEventListener("change", (e) => {
      checks[idx] = e.target.checked;
      saveDayState(d.day, { checks });
      updateStatusBadge(checks);
    });
    cBox.appendChild(row);
  });
  updateStatusBadge(checks);

  // Auto-save textareas
  ["h1Notes", "h2Dictation", "h2Transcript", "h3Editor", "h4TtsText", "h5ErrorLog"].forEach(id => {
    const el = document.getElementById(id);
    el.oninput = () => {
      saveDayState(d.day, { [id]: el.value });
      if (id === "h3Editor") updateWordCount();
    };
  });

  applyTranscriptLock();
}

function updateStatusBadge(checks) {
  const b = document.getElementById("dayStatusBadge");
  const allDone = checks.every(Boolean);
  b.textContent = allDone ? "DAY CLEARED" : `${checks.filter(Boolean).length}/5 CHECKS`;
  b.className = "badge " + (allDone ? "green" : "amber");
}

function setupTabs() {
  document.querySelectorAll(".tab-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      const target = btn.dataset.tab;
      document.querySelectorAll(".tab-panel").forEach(p => p.style.display = "none");
      document.getElementById(`tab-${target}`).style.display = "block";
      document.getElementById("timerBar").style.display = target === "fc" ? "none" : "flex";
    });
  });
}

function loadTimerStep(name, mins, key) {
  clearInterval(timerInterval);
  timerInterval = null;
  activeStepKey = key;
  timerSeconds = mins * 60;
  document.getElementById("timerTaskName").textContent = name;
  renderTimer();
}

function renderTimer() {
  const m = String(Math.floor(timerSeconds / 60)).padStart(2, "0");
  const s = String(timerSeconds % 60).padStart(2, "0");
  document.getElementById("timerDisplay").textContent = `${m}:${s}`;
}

function setupTimer() {
  document.getElementById("timerStartBtn").addEventListener("click", () => {
    if (timerInterval) return;
    timerInterval = setInterval(() => {
      if (timerSeconds > 0) {
        timerSeconds--;
        renderTimer();
      } else {
        clearInterval(timerInterval);
        timerInterval = null;
        playChime();
        if (activeStepKey) {
          const st = getDayState(currentDayId);
          const doneSteps = st.doneSteps || {};
          doneSteps[activeStepKey] = true;
          saveDayState(currentDayId, { doneSteps });
          if (activeStepKey === "h2_0") {
            transcriptLocked = false;
            applyTranscriptLock();
          }
          renderDay();
        }
      }
    }, 1000);
  });
  document.getElementById("timerPauseBtn").addEventListener("click", () => {
    clearInterval(timerInterval);
    timerInterval = null;
  });
  document.getElementById("timerResetBtn").addEventListener("click", () => {
    clearInterval(timerInterval);
    timerInterval = null;
    if (activeStepKey) {
      const [h, idx] = activeStepKey.split("_");
      timerSeconds = HOUR_STEPS[h][Number(idx)].mins * 60;
      renderTimer();
    }
  });
}

// HOUR 2: Chunked Audio & Diff
function applyTranscriptLock() {
  const ta = document.getElementById("h2Transcript");
  const badge = document.getElementById("transcriptLockBadge");
  const btn = document.getElementById("toggleLockBtn");
  if (transcriptLocked) {
    ta.style.filter = "blur(8px)";
    ta.style.userSelect = "none";
    badge.textContent = "LOCKED";
    badge.className = "badge red";
    btn.textContent = "Unlock Transcript";
  } else {
    ta.style.filter = "none";
    ta.style.userSelect = "auto";
    badge.textContent = "UNLOCKED";
    badge.className = "badge green";
    btn.textContent = "Lock Transcript";
  }
}

function setupHour2() {
  const player = document.getElementById("audioPlayer");
  document.getElementById("audioFileInput").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (file) player.src = URL.createObjectURL(file);
  });

  document.getElementById("chunkStartBtn").addEventListener("click", () => {
    if (!player.src) return alert("Load an MP3 audio file first.");
    stopChunkLoop();
    const playSec = Number(document.getElementById("chunkPlaySec").value) || 7;
    const pauseSec = Number(document.getElementById("chunkPauseSec").value) || 13;
    const status = document.getElementById("chunkStatus");

    function runCycle() {
      if (player.ended) { status.textContent = "Audio finished."; return; }
      status.textContent = `Playing chunk (${playSec}s)...`;
      player.play();
      chunkInterval = setTimeout(() => {
        player.pause();
        status.textContent = `Paused for dictation (${pauseSec}s)...`;
        chunkInterval = setTimeout(runCycle, pauseSec * 1000);
      }, playSec * 1000);
    }
    runCycle();
  });

  function stopChunkLoop() {
    clearTimeout(chunkInterval);
    chunkInterval = null;
    player.pause();
    document.getElementById("chunkStatus").textContent = "Stopped.";
  }
  document.getElementById("chunkStopBtn").addEventListener("click", stopChunkLoop);

  document.getElementById("toggleLockBtn").addEventListener("click", () => {
    transcriptLocked = !transcriptLocked;
    applyTranscriptLock();
  });

  document.getElementById("runDiffBtn").addEventListener("click", () => {
    if (transcriptLocked) return alert("Unlock the transcript first (or finish the 20-min timer).");
    const userText = document.getElementById("h2Dictation").value.trim();
    const refText = document.getElementById("h2Transcript").value.trim();
    if (!userText || !refText) return alert("Both dictation and official transcript are required.");

    const out = document.getElementById("diffOutput");
    out.innerHTML = "";
    let totalRef = 0, matched = 0;

    if (window.Diff) {
      const parts = Diff.diffWords(refText, userText, { ignoreCase: true });
      parts.forEach(p => {
        const span = document.createElement("span");
        const words = p.value.trim().split(/\s+/).filter(Boolean).length;
        if (!p.added && !p.removed) {
          span.className = "diff-ok";
          totalRef += words;
          matched += words;
        } else if (p.removed) {
          span.className = "diff-miss";
          totalRef += words;
        } else {
          span.className = "diff-extra";
        }
        span.textContent = p.value;
        out.appendChild(span);
      });
    } else {
      out.textContent = "Diff library unavailable offline. Compare manually.";
    }
    const pct = totalRef > 0 ? Math.round((matched / totalRef) * 100) : 0;
    const scoreEl = document.getElementById("diffScore");
    scoreEl.style.display = "inline-block";
    scoreEl.textContent = `Accuracy: ${pct}%`;
    scoreEl.className = "badge " + (pct >= 75 ? "green" : "red");
  });
}

// HOUR 3: Word Counter
function updateWordCount() {
  const text = document.getElementById("h3Editor").value.trim();
  const count = text ? text.split(/\s+/).length : 0;
  const [minW, maxW] = document.getElementById("wcMode").value.split("-").map(Number);
  const badge = document.getElementById("wcBadge");
  badge.textContent = `${count} words (${minW}–${maxW})`;
  badge.className = "wc-badge" + (count >= minW && count <= maxW ? " valid" : "");
}
function setupHour3() {
  document.getElementById("wcMode").addEventListener("change", updateWordCount);
}

// HOUR 4: Voice Recorder & TTS
function setupHour4() {
  let mediaRecorder = null;
  let chunks = [];
  const startBtn = document.getElementById("recStartBtn");
  const stopBtn = document.getElementById("recStopBtn");
  const status = document.getElementById("recStatus");
  const list = document.getElementById("recordingsList");

  startBtn.addEventListener("click", async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaRecorder = new MediaRecorder(stream);
      chunks = [];
      mediaRecorder.ondataavailable = e => chunks.push(e.data);
      mediaRecorder.onstop = () => {
        const blob = new Blob(chunks, { type: "audio/webm" });
        const url = URL.createObjectURL(blob);
        const wrap = document.createElement("div");
        wrap.innerHTML = `<div class="anchor-label">Recording (${new Date().toLocaleTimeString()})</div><audio controls src="${url}" style="width:100%;margin-top:4px;"></audio>`;
        list.prepend(wrap);
      };
      mediaRecorder.start();
      startBtn.disabled = true;
      stopBtn.disabled = false;
      status.textContent = "Recording live...";
    } catch (e) {
      status.textContent = "Microphone access denied or unavailable.";
    }
  });

  stopBtn.addEventListener("click", () => {
    if (mediaRecorder) mediaRecorder.stop();
    startBtn.disabled = false;
    stopBtn.disabled = true;
    status.textContent = "Recording saved below.";
  });

  document.getElementById("ttsPlayBtn").addEventListener("click", () => {
    const txt = document.getElementById("h4TtsText").value.trim();
    if (!txt) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(txt);
    u.lang = "fr-FR";
    u.rate = Number(document.getElementById("ttsSpeed").value) || 1.0;
    window.speechSynthesis.speak(u);
  });
  document.getElementById("ttsStopBtn").addEventListener("click", () => window.speechSynthesis.cancel());
}

// FLASHCARDS
function renderFlashcard() {
  document.getElementById("fcCountBadge").textContent = `${flashcards.length} cards`;
  const front = document.getElementById("fcFront");
  const back = document.getElementById("fcBack");
  const note = document.getElementById("fcNote");
  back.style.display = "none";
  note.style.display = "none";
  if (flashcards.length === 0) {
    front.textContent = "No flashcards yet. Paste JSON on the right to add cards.";
    return;
  }
  const card = flashcards[fcIndex % flashcards.length];
  front.textContent = card.front_cloze;
  back.textContent = card.full_sentence || card.back_answer;
  note.textContent = card.note || "";
}

function setupFlashcards() {
  renderFlashcard();
  const flip = () => {
    if (!flashcards.length) return;
    document.getElementById("fcBack").style.display = "block";
    document.getElementById("fcNote").style.display = "block";
  };
  document.getElementById("fcStage").addEventListener("click", flip);
  document.getElementById("fcFlipBtn").addEventListener("click", flip);
  document.getElementById("fcGoodBtn").addEventListener("click", () => {
    if (!flashcards.length) return;
    fcIndex = (fcIndex + 1) % flashcards.length;
    renderFlashcard();
  });
  document.getElementById("fcAgainBtn").addEventListener("click", () => {
    if (!flashcards.length) return;
    const [cur] = flashcards.splice(fcIndex % flashcards.length, 1);
    flashcards.splice(Math.min(flashcards.length, (fcIndex % Math.max(1, flashcards.length)) + 2), 0, cur);
    localStorage.setItem("tcf_flashcards", JSON.stringify(flashcards));
    renderFlashcard();
  });
  document.getElementById("fcAddBtn").addEventListener("click", () => {
    try {
      const parsed = JSON.parse(document.getElementById("fcJsonInput").value);
      if (!Array.isArray(parsed)) throw new Error("Must be a JSON array");
      flashcards = flashcards.concat(parsed);
      localStorage.setItem("tcf_flashcards", JSON.stringify(flashcards));
      document.getElementById("fcJsonInput").value = "";
      renderFlashcard();
      alert(`Added ${parsed.length} flashcards.`);
    } catch (e) {
      alert("Invalid JSON: " + e.message);
    }
  });
  document.getElementById("fcClearBtn").addEventListener("click", () => {
    if (confirm("Delete all saved flashcards?")) {
      flashcards = [];
      localStorage.setItem("tcf_flashcards", "[]");
      renderFlashcard();
    }
  });
}

// BACKUP EXPORT / IMPORT
function setupBackup() {
  document.getElementById("exportBtn").addEventListener("click", () => {
    const dump = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k.startsWith("tcf_")) dump[k] = localStorage.getItem(k);
    }
    const blob = new Blob([JSON.stringify(dump, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `tcf_backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  });
  const fileIn = document.getElementById("importFile");
  document.getElementById("importBtn").addEventListener("click", () => fileIn.click());
  fileIn.addEventListener("change", (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result);
        Object.keys(data).forEach(k => localStorage.setItem(k, data[k]));
        location.reload();
      } catch (err) { alert("Invalid backup file."); }
    };
    reader.readAsText(f);
  });
}

init();