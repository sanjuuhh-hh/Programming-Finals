/* ============================================================
   LIFT - Workout Tracker
   Data is stored per user in localStorage.
   ============================================================ */

const DEFAULT_EXERCISES = [
    "Bench Press", "Squat", "Push-up", "Shoulder Press", "Bicep Curl",
    "Lat Pulldown", "Plank", "Lunges", "Deadlift", "Crunches"
];

let signupMode = false;
let currentUser = null;
let data = { plans: [], workouts: [], customExercises: [] };
let active = null;          // the workout currently in progress
let draftPlan = null;       // plan being edited in the modal
let editingPlanId = null;
let timerInterval = null;

/* ---------- helpers ---------- */

const $ = id => document.getElementById(id);

function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, c => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));
}

function readJSON(key, fallback) {
    try {
        const raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
        return fallback;
    }
}

function allExercises() {
    return [...DEFAULT_EXERCISES, ...data.customExercises];
}

function formatDate(iso) {
    return new Date(iso).toLocaleDateString(undefined, {
        weekday: "short", month: "short", day: "numeric", year: "numeric"
    });
}

function formatDuration(seconds) {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    if (m >= 60) {
        return Math.floor(m / 60) + "h " + (m % 60) + "m";
    }
    return String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0");
}

/* ---------- storage ---------- */

function loadData() {
    const saved = readJSON("liftData:" + currentUser, {});
    data = {
        plans: saved.plans || [],
        workouts: saved.workouts || [],
        customExercises: saved.customExercises || []
    };
    active = readJSON("liftActive:" + currentUser, null);
}

function saveData() {
    localStorage.setItem("liftData:" + currentUser, JSON.stringify(data));
}

function saveActive() {
    if (active) {
        localStorage.setItem("liftActive:" + currentUser, JSON.stringify(active));
    } else {
        localStorage.removeItem("liftActive:" + currentUser);
    }
}

/* ---------- auth ---------- */

function switchMode() {
    signupMode = !signupMode;
    $("authTitle").textContent = signupMode ? "Create Account" : "Sign In";
    $("authBtn").textContent = signupMode ? "Create Account" : "Sign In";
    $("switchBtn").textContent = signupMode ? "Back to Sign In" : "Create Account";
    $("error").textContent = "";
}

function auth() {
    const email = $("email").value.trim().toLowerCase();
    const password = $("password").value;
    const users = readJSON("liftUsers", {});

    if (!email || password.length < 6) {
        $("error").textContent = "Enter an email and password with at least 6 characters.";
        return;
    }

    if (signupMode) {
        if (users[email]) {
            $("error").textContent = "Account already exists.";
            return;
        }
        users[email] = password;
        localStorage.setItem("liftUsers", JSON.stringify(users));
    } else if (users[email] !== password) {
        $("error").textContent = "Incorrect email or password.";
        return;
    }

    $("error").textContent = "";
    $("password").value = "";
    localStorage.setItem("liftCurrentUser", email);
    showApp();
}

function showApp() {
    currentUser = localStorage.getItem("liftCurrentUser");
    loadData();
    $("auth").style.display = "none";
    $("app").style.display = "block";
    render();
    startTimer();
}

function logout() {
    localStorage.removeItem("liftCurrentUser");
    clearInterval(timerInterval);
    currentUser = null;
    active = null;
    closeModals();
    $("app").style.display = "none";
    $("auth").style.display = "block";
}

function toggleDark() {
    document.body.classList.toggle("dark");
    localStorage.setItem("liftDark", document.body.classList.contains("dark"));
}

/* ---------- exercise library ---------- */

function addCustomExercise() {
    const input = $("customExercise");
    const name = input.value.trim();
    if (!name) return;

    const exists = allExercises().some(e => e.toLowerCase() === name.toLowerCase());
    if (!exists) {
        data.customExercises.push(name);
        saveData();
    }
    input.value = "";
    render();
}

function removeCustomExercise(index) {
    data.customExercises.splice(index, 1);
    saveData();
    render();
}

function exerciseOptions() {
    return allExercises().map(e => `<option value="${esc(e)}">${esc(e)}</option>`).join("");
}

/* ---------- plans ---------- */

function openPlanModal(planId) {
    editingPlanId = planId || null;
    const plan = data.plans.find(p => p.id === planId);

    draftPlan = plan
        ? { name: plan.name, exercises: plan.exercises.map(e => ({ ...e })) }
        : { name: "", exercises: [] };

    $("planModalTitle").textContent = plan ? "Edit Plan" : "New Plan";
    $("planName").value = draftPlan.name;
    $("planError").textContent = "";
    $("planAddSelect").innerHTML = exerciseOptions();
    renderPlanDraft();

    closeModals();
    $("planModal").classList.add("open");
}

function renderPlanDraft() {
    if (!draftPlan.exercises.length) {
        $("planExercises").innerHTML = `<p class="muted empty">No exercises yet. Add some below.</p>`;
        return;
    }

    $("planExercises").innerHTML = draftPlan.exercises.map((ex, i) => `
        <div class="plan-row">
            <span class="plan-row-name">${esc(ex.name)}</span>
            <label class="sets-label">
                Sets
                <input type="number" min="1" max="20" value="${ex.sets}"
                       oninput="draftPlan.exercises[${i}].sets = Math.max(1, parseInt(this.value) || 1)">
            </label>
            <button class="mini danger" onclick="removeExerciseFromPlan(${i})">✕</button>
        </div>
    `).join("");
}

function addExerciseToPlan() {
    const name = $("planAddSelect").value;
    if (!name) return;
    if (draftPlan.exercises.some(e => e.name === name)) {
        $("planError").textContent = name + " is already in this plan.";
        return;
    }
    $("planError").textContent = "";
    draftPlan.exercises.push({ name: name, sets: 3 });
    renderPlanDraft();
}

function removeExerciseFromPlan(index) {
    draftPlan.exercises.splice(index, 1);
    renderPlanDraft();
}

function savePlan() {
    const name = $("planName").value.trim();

    if (!name) {
        $("planError").textContent = "Give your plan a name.";
        return;
    }
    if (!draftPlan.exercises.length) {
        $("planError").textContent = "Add at least one exercise.";
        return;
    }

    if (editingPlanId) {
        const plan = data.plans.find(p => p.id === editingPlanId);
        plan.name = name;
        plan.exercises = draftPlan.exercises;
    } else {
        data.plans.push({ id: uid(), name: name, exercises: draftPlan.exercises });
    }

    saveData();
    closeModals();
    render();
}

function deletePlan(planId) {
    const plan = data.plans.find(p => p.id === planId);
    if (!plan || !confirm('Delete plan "' + plan.name + '"?')) return;
    data.plans = data.plans.filter(p => p.id !== planId);
    saveData();
    render();
}

/* ---------- starting / running a workout ---------- */

function lastPerformance(exerciseName) {
    for (let i = data.workouts.length - 1; i >= 0; i--) {
        const match = data.workouts[i].exercises.find(e => e.name === exerciseName);
        if (match && match.sets.length) {
            return match.sets[match.sets.length - 1];
        }
    }
    return null;
}

function newSet(exerciseName) {
    const last = lastPerformance(exerciseName);
    return {
        weight: "",
        reps: "",
        done: false,
        pw: last ? last.weight : "",   // placeholder from last time
        pr: last ? last.reps : ""
    };
}

function openStartModal() {
    if (active) {
        $("activeSection").scrollIntoView({ behavior: "smooth" });
        return;
    }

    $("startList").innerHTML = data.plans.length
        ? data.plans.map(p => `
            <button class="start-plan" onclick="startWorkout('${p.id}')">
                <strong>${esc(p.name)}</strong>
                <small>${p.exercises.length} exercises · ${totalPlanSets(p)} sets</small>
            </button>`).join("")
        : `<p class="muted empty">No plans yet. Create one, or start an empty workout.</p>`;

    $("startModal").classList.add("open");
}

function totalPlanSets(plan) {
    return plan.exercises.reduce((sum, e) => sum + e.sets, 0);
}

function startWorkout(planId) {
    const plan = data.plans.find(p => p.id === planId);

    active = {
        id: uid(),
        name: plan ? plan.name : "Quick Workout",
        planId: plan ? plan.id : null,
        startedAt: Date.now(),
        exercises: plan
            ? plan.exercises.map(e => ({
                name: e.name,
                sets: Array.from({ length: e.sets }, () => newSet(e.name))
            }))
            : []
    };

    saveActive();
    closeModals();
    render();
    startTimer();
    $("activeSection").scrollIntoView({ behavior: "smooth" });
}

function addExerciseToActive() {
    const name = $("activeAddSelect").value;
    if (!active || !name) return;
    if (active.exercises.some(e => e.name === name)) return;

    active.exercises.push({ name: name, sets: [newSet(name)] });
    saveActive();
    renderActive();
}

function removeExercise(ei) {
    active.exercises.splice(ei, 1);
    saveActive();
    renderActive();
}

function addSet(ei) {
    const ex = active.exercises[ei];
    const prev = ex.sets[ex.sets.length - 1];
    const set = newSet(ex.name);
    if (prev) {
        set.pw = prev.weight || prev.pw;
        set.pr = prev.reps || prev.pr;
    }
    ex.sets.push(set);
    saveActive();
    renderActive();
}

function removeSet(ei) {
    const ex = active.exercises[ei];
    if (ex.sets.length > 1) {
        ex.sets.pop();
        saveActive();
        renderActive();
    }
}

function updateSet(ei, si, field, value) {
    active.exercises[ei].sets[si][field] = value;
    saveActive();
}

function toggleSet(ei, si) {
    const set = active.exercises[ei].sets[si];
    set.done = !set.done;

    // if the user checks a set without typing, use the placeholder values
    if (set.done) {
        if (set.weight === "" && set.pw !== "") set.weight = set.pw;
        if (set.reps === "" && set.pr !== "") set.reps = set.pr;
    }

    saveActive();
    renderActive();
}

function cancelWorkout() {
    if (!confirm("Cancel this workout? Nothing will be saved.")) return;
    active = null;
    saveActive();
    clearInterval(timerInterval);
    render();
}

function finishWorkout() {
    const exercises = active.exercises
        .map(ex => ({
            name: ex.name,
            sets: ex.sets
                .filter(s => s.done)
                .map(s => ({
                    weight: parseFloat(s.weight) || 0,
                    reps: parseInt(s.reps) || 0
                }))
        }))
        .filter(ex => ex.sets.length);

    if (!exercises.length) {
        if (!confirm("No sets were completed. Discard this workout?")) return;
        active = null;
        saveActive();
        clearInterval(timerInterval);
        render();
        return;
    }

    data.workouts.push({
        id: active.id,
        name: active.name,
        date: new Date().toISOString(),
        duration: Math.floor((Date.now() - active.startedAt) / 1000),
        exercises: exercises
    });

    saveData();
    active = null;
    saveActive();
    clearInterval(timerInterval);
    render();
}

function deleteWorkout(id) {
    if (!confirm("Delete this workout from your history?")) return;
    data.workouts = data.workouts.filter(w => w.id !== id);
    saveData();
    render();
}

function startTimer() {
    clearInterval(timerInterval);
    if (!active) return;
    updateTimer();
    timerInterval = setInterval(updateTimer, 1000);
}

function updateTimer() {
    if (!active) return;
    $("timer").textContent = formatDuration(Math.floor((Date.now() - active.startedAt) / 1000));
}

/* ---------- stats ---------- */

function workoutVolume(workout) {
    return workout.exercises.reduce((sum, ex) =>
        sum + ex.sets.reduce((s, set) => s + set.weight * set.reps, 0), 0);
}

function workoutSetCount(workout) {
    return workout.exercises.reduce((sum, ex) => sum + ex.sets.length, 0);
}

/* ---------- rendering ---------- */

function render() {
    renderStats();
    renderPlans();
    renderActive();
    renderLibrary();
    renderHistory();
}

function renderStats() {
    const sets = data.workouts.reduce((sum, w) => sum + workoutSetCount(w), 0);
    const volume = data.workouts.reduce((sum, w) => sum + workoutVolume(w), 0);

    $("total").textContent = data.workouts.length;
    $("totalSets").textContent = sets;
    $("totalPlans").textContent = data.plans.length;
    $("totalVolume").textContent = Math.round(volume).toLocaleString();
    $("startBtn").textContent = active ? "▶ Resume Workout" : "+ Start Workout";
}

function renderPlans() {
    if (!data.plans.length) {
        $("plans").innerHTML = `<p class="muted empty">No plans yet. Hit "New Plan" to build your first one.</p>`;
        return;
    }

    $("plans").innerHTML = data.plans.map(plan => `
        <div class="flip-card" tabindex="0">
            <div class="flip-inner">
                <div class="flip-face flip-front">
                    <span class="tag">PLAN</span>
                    <h3>${esc(plan.name)}</h3>
                    <p class="muted">${plan.exercises.length} exercises · ${totalPlanSets(plan)} sets</p>
                    <small class="flip-hint">Tap to flip ↻</small>
                </div>
                <div class="flip-face flip-back">
                    <ul class="back-list">
                        ${plan.exercises.map(e => `
                            <li><span>${esc(e.name)}</span><b>${e.sets} sets</b></li>
                        `).join("")}
                    </ul>
                    <div class="back-actions">
                        <button class="mini accent" onclick="startWorkout('${plan.id}')">Start</button>
                        <button class="mini" onclick="openPlanModal('${plan.id}')">Edit</button>
                        <button class="mini danger" onclick="deletePlan('${plan.id}')">Delete</button>
                    </div>
                </div>
            </div>
        </div>
    `).join("");
}

function renderActive() {
    $("activeSection").style.display = active ? "block" : "none";
    $("startBtn").textContent = active ? "▶ Resume Workout" : "+ Start Workout";
    if (!active) return;

    $("activeName").textContent = active.name;
    $("activeAddSelect").innerHTML = exerciseOptions();

    const totalSets = active.exercises.reduce((n, e) => n + e.sets.length, 0);
    const doneSets = active.exercises.reduce((n, e) => n + e.sets.filter(s => s.done).length, 0);
    $("progress").textContent = doneSets + "/" + totalSets + " sets";

    if (!active.exercises.length) {
        $("activeExercises").innerHTML = `<p class="muted empty">Add an exercise below to begin.</p>`;
        return;
    }

    $("activeExercises").innerHTML = active.exercises.map((ex, ei) => `
        <div class="ex-card">
            <div class="ex-head">
                <h4>${esc(ex.name)}</h4>
                <button class="mini danger" onclick="removeExercise(${ei})" title="Remove exercise">✕</button>
            </div>
            <div class="set-head"><span>Set</span><span>Weight</span><span>Reps</span><span></span></div>
            ${ex.sets.map((s, si) => `
                <div class="set-row ${s.done ? "done" : ""}">
                    <span class="set-num">${si + 1}</span>
                    <input type="number" min="0" step="any" inputmode="decimal"
                           value="${esc(s.weight)}" placeholder="${esc(s.pw || "0")}"
                           oninput="updateSet(${ei}, ${si}, 'weight', this.value)">
                    <input type="number" min="0" inputmode="numeric"
                           value="${esc(s.reps)}" placeholder="${esc(s.pr || "0")}"
                           oninput="updateSet(${ei}, ${si}, 'reps', this.value)">
                    <button class="check ${s.done ? "on" : ""}" onclick="toggleSet(${ei}, ${si})"
                            title="Mark set done">✓</button>
                </div>
            `).join("")}
            <div class="ex-actions">
                <button class="mini" onclick="addSet(${ei})">+ Set</button>
                <button class="mini" onclick="removeSet(${ei})">− Set</button>
            </div>
        </div>
    `).join("");
}

function renderLibrary() {
    const custom = data.customExercises;

    $("library").innerHTML =
        DEFAULT_EXERCISES.map(e => `<span class="chip">${esc(e)}</span>`).join("") +
        custom.map((e, i) => `
            <span class="chip custom">${esc(e)}
                <button onclick="removeCustomExercise(${i})" title="Remove">×</button>
            </span>`).join("");
}

function renderHistory() {
    if (!data.workouts.length) {
        $("history").innerHTML = `<p class="muted empty">No workouts logged yet.</p>`;
        return;
    }

    $("history").innerHTML = data.workouts.slice().reverse().map(w => `
        <div class="flip-card" tabindex="0">
            <div class="flip-inner">
                <div class="flip-face flip-front">
                    <span class="tag">${esc(formatDate(w.date))}</span>
                    <h3>${esc(w.name)}</h3>
                    <p class="muted">
                        ${w.exercises.length} exercises · ${workoutSetCount(w)} sets<br>
                        ${Math.round(workoutVolume(w)).toLocaleString()} volume · ${formatDuration(w.duration)}
                    </p>
                    <small class="flip-hint">Tap to flip ↻</small>
                </div>
                <div class="flip-face flip-back">
                    <ul class="back-list">
                        ${w.exercises.map(ex => `
                            <li class="history-ex">
                                <span>${esc(ex.name)}</span>
                                <em>${ex.sets.map(s => s.weight + "×" + s.reps).join(", ")}</em>
                            </li>
                        `).join("")}
                    </ul>
                    <div class="back-actions">
                        <button class="mini danger" onclick="deleteWorkout('${w.id}')">Delete</button>
                    </div>
                </div>
            </div>
        </div>
    `).join("");
}

/* ---------- modals & global events ---------- */

function closeModals() {
    document.querySelectorAll(".modal-backdrop").forEach(m => m.classList.remove("open"));
}

document.addEventListener("click", e => {
    // flip cards (ignore clicks on buttons inside them)
    const card = e.target.closest(".flip-card");
    if (card && !e.target.closest("button")) {
        card.classList.toggle("flipped");
    }

    // click on the dark backdrop closes the modal
    if (e.target.classList.contains("modal-backdrop")) {
        closeModals();
    }
});

document.addEventListener("keydown", e => {
    if (e.key === "Escape") closeModals();

    const card = e.target.closest && e.target.closest(".flip-card");
    if (card && (e.key === "Enter" || e.key === " ") && e.target === card) {
        e.preventDefault();
        card.classList.toggle("flipped");
    }

    if (e.key === "Enter") {
        if (e.target.id === "email" || e.target.id === "password") auth();
        if (e.target.id === "customExercise") addCustomExercise();
    }
});

/* ---------- init ---------- */

if (localStorage.getItem("liftDark") === "true") {
    document.body.classList.add("dark");
}

if (localStorage.getItem("liftCurrentUser")) {
    showApp();
}