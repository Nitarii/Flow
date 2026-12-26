
(() => {
  "use strict";

  const STORAGE_KEY = "projectflow.data.v1";
  const PREFS_KEY = "projectflow.prefs.v1";
  const i18n = window.FlowI18n;
  const t = (key, params) => i18n.t(key, params);
  try { i18n.setLanguage(JSON.parse(localStorage.getItem(PREFS_KEY) || "{}").language); } catch { i18n.setLanguage("auto"); }
  let storageMessageKey = "";
  let saveStatusKey = "Données enregistrées localement";

  const STATUSES = [
    { id: "todo", get label() { return t("À FAIRE"); }, color: "#7d8799" },
    { id: "ready", get label() { return t("PRÊT"); }, color: "#32bada" },
    { id: "progress", get label() { return t("EN COURS"); }, color: "#7c8cff" },
    { id: "review", get label() { return t("VALIDATION"); }, color: "#ffbd5b" },
    { id: "done", get label() { return t("TERMINÉ"); }, color: "#54d6a0" }
  ];

  const COLORS = ["#7c8cff", "#54d6a0", "#ffbd5b", "#ff667d", "#b77cff", "#49c7ff", "#ff8f5a", "#72e6de"];

  const refs = {
    html: document.documentElement,
    projectList: document.querySelector("#projectList"),
    projectCountBadge: document.querySelector("#projectCountBadge"),
    breadcrumbProject: document.querySelector("#breadcrumbProject"),
    workspace: document.querySelector("#workspace"),
    emptyState: document.querySelector("#emptyState"),
    board: document.querySelector("#board"),
    projectTitle: document.querySelector("#projectTitle"),
    projectDescription: document.querySelector("#projectDescription"),
    searchInput: document.querySelector("#searchInput"),
    priorityFilter: document.querySelector("#priorityFilter"),
    modalBackdrop: document.querySelector("#modalBackdrop"),
    modalForm: document.querySelector("#modalForm"),
    modalTitle: document.querySelector("#modalTitle"),
    modalKicker: document.querySelector("#modalKicker"),
    themeButtons: [...document.querySelectorAll("[data-theme-choice]")],
    toneSwitch: document.querySelector("#toneSwitch"),
    settingsBtn: document.querySelector("#settingsBtn"),
    settingsPanel: document.querySelector("#settingsPanel"),
    closeSettingsBtn: document.querySelector("#closeSettingsBtn"),
    visualEffectsSwitch: document.querySelector("#visualEffectsSwitch"),
    nativeDragRegion: document.querySelector("#nativeDragRegion"),
    nativeWindowControls: document.querySelector("#nativeWindowControls"),
    nativeMinimizeBtn: document.querySelector("#nativeMinimizeBtn"),
    nativeMaximizeBtn: document.querySelector("#nativeMaximizeBtn"),
    nativeCloseBtn: document.querySelector("#nativeCloseBtn"),
    shortcutsPanel: document.querySelector("#shortcutsPanel"),
    sidebar: document.querySelector(".sidebar"),
    toastContainer: document.querySelector("#toastContainer"),
    importInput: document.querySelector("#importInput"),
    storageNotice: document.querySelector("#storageNotice"),
    storageNoticeText: document.querySelector("#storageNoticeText"),
    saveStatus: document.querySelector("#saveStatus"),
  };
  const $ = id => document.getElementById(id);
  const {icon} = FlowPocket;
  const quickDrafts = new Map();
  let planning = null;
  let sync, navigation, otherTab=false, atHome=false, view="columns";
  let storageReadError = null;
  let recoveryRaw = null;

  function applyLegacyMigration() {
    const legacy = window.__FLOW_LEGACY_MIGRATION__;
    if (!legacy || typeof legacy !== "object") return false;

    try {
      const marker = "projectflow.migration.v9";
      const migrationId = legacy.id || "legacy-v8";
      if (localStorage.getItem(marker) === migrationId) return false;
      let imported = false;
      if (typeof legacy.data === "string" && legacy.data.trim()) {
        const parsed = JSON.parse(legacy.data);
        FlowDataModel.normalizeState(parsed, uid);
        const currentRaw = localStorage.getItem(STORAGE_KEY);
        if (!currentRaw) {
          localStorage.setItem(STORAGE_KEY, legacy.data);
          imported = true;
        } else {
          const current = JSON.parse(currentRaw);
          FlowDataModel.normalizeState(current, uid);
          const knownIds = new Set(current.projects.map(project => project.id));
          const recovered = parsed.projects.filter(project => !knownIds.has(project.id));
          if (recovered.length) {
            // Keep a copy before merging; existing projects always take precedence.
            localStorage.setItem("projectflow.before-migration.v9", currentRaw);
            current.projects.push(...recovered);
            if (!current.projects.some(project => project.id === current.activeProjectId)) {
              current.activeProjectId = recovered[0].id;
            }
            localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
            imported = true;
          }
        }
      }
      if (!localStorage.getItem(PREFS_KEY) && typeof legacy.prefs === "string" && legacy.prefs.trim()) {
        FlowDataModel.normalizePrefs(JSON.parse(legacy.prefs));
        localStorage.setItem(PREFS_KEY, legacy.prefs);
      }
      localStorage.setItem(marker, migrationId);
      return imported;
    } catch (error) {
      console.error("Flow: migration V8 impossible", error);
      return false;
    }
  }

  const migratedLegacyData = applyLegacyMigration();
  let state = loadState();
  let prefs = loadPrefs();
  let modalContext = null;
  let attachmentEditor = null;
  let taskSavePending = false;
  let exportPending = false;
  let appliedTheme = "";
  let windowPaused = false;
  let searchTimer = null;
  let importPending = false;
  let modalSnapshot = "";
  let modalReturnFocus = null;
  let numberFormatter = new Intl.NumberFormat(i18n.locale);
  let appliedLanguage = "";
  let renderedDay = todayISO();
  let boardIdentity = "";
  const boardCards = new Map();
  const projectStatsCache = new WeakMap();
  const previewCache = new WeakMap();
  const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");

  const launchParams = new URLSearchParams(window.location.search);
  const nativePort = Number.parseInt(launchParams.get("port") || "", 10);
  const nativeToken = launchParams.get("token") || "";
  const isLegacyNativeShell = !window.FlowMobile && launchParams.get("native") === "1" && Number.isInteger(nativePort) && nativePort > 0;
  const isNeutralinoShell = Boolean(window.Neutralino && window.Neutralino.window && window.Neutralino.app);
  const isNativeShell = isNeutralinoShell || isLegacyNativeShell;

  if (isNeutralinoShell) {
    refs.html.classList.add("native-shell", "native-frameless", "neutralino-shell");
    document.title = "Flow";
    try {
      // Register before connecting so the ready event cannot be missed.
      Neutralino.events.on("ready", async () => {
        try {
          await Neutralino.window.setDraggableRegion(refs.nativeDragRegion, {
            exclude: [...refs.nativeDragRegion.querySelectorAll(".topbar-actions, button, input, textarea, select, label, a, [role='button'], [role='switch']")]
          });
          await Neutralino.window.setDraggableRegion(document.querySelector(".brand-row"), {
            exclude: [document.querySelector("#closeSidebarBtn")]
          });
          await updateWindowControls();
          window.FlowUpdates?.init({beforeInstall: async () => {
            if (taskSavePending || attachmentEditor?.pending || exportPending || importPending ||
                (modalContext && formSnapshot() !== modalSnapshot)) {
              toast(t("Enregistre tes modifications avant de redémarrer Flow."));
              return false;
            }
            if (storageReadError || refs.saveStatus.classList.contains("save-error")) {
              toast(t("Rétablis l’enregistrement avant d’installer la mise à jour."));
              return false;
            }
            if (modalContext) closeModal(true);
            return true;
          }});
        } catch (error) {
          console.warn("Flow: initialisation de la barre native", error);
          toast(t("Impossible d’activer le déplacement de la fenêtre"));
        }
      });
      ["windowMaximize", "windowRestore", "windowFullScreenEnter", "windowFullScreenExit"].forEach(name => {
        Neutralino.events.on(name, () => updateWindowControls().catch(console.warn));
      });
      Neutralino.events.on("windowClose", () => nativeCommand("close"));
      Neutralino.events.on("windowFocus", () => {
        refreshCalendarDay();
        updateWindowControls().catch(console.warn);
      });
      Neutralino.events.on("windowMinimize", () => {
        windowPaused = true;
        refs.html.dataset.paused = "true";
        applyTheme();
      });
      Neutralino.events.on("windowRestore", () => {
        windowPaused = false;
        refs.html.dataset.paused = String(document.hidden);
        applyTheme();
      });
      Neutralino.init();
    } catch (error) {
      console.warn("Flow: Neutralino init", error);
    }
  }
  else if (isLegacyNativeShell) {
    refs.html.classList.add("native-shell");
    if (nativeToken) document.title = `FLOW_NATIVE_${nativeToken}`;

    let nativeFrameAttempts = 0;
    const nativeFrameTimer = window.setInterval(async () => {
      nativeFrameAttempts += 1;
      try {
        const response = await fetch(`http://127.0.0.1:${nativePort}/status?t=${Date.now()}`, {
          method: "GET", cache: "no-store", mode: "cors"
        });
        const status = await response.text();
        if (status.startsWith("FRAMELESS")) {
          refs.html.classList.add("native-frameless");
          document.title = "Flow";
          window.clearInterval(nativeFrameTimer);
          return;
        }
      } catch {}
      if (nativeFrameAttempts >= 100) {
        document.title = "Flow";
        window.clearInterval(nativeFrameTimer);
      }
    }, 200);
  }

  function uid(prefix = "id") {
    if (crypto?.randomUUID) return `${prefix}_${crypto.randomUUID()}`;
    return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  }

  function todayISO() {
    const d = new Date();
    const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0, 10);
  }

  function plusDaysISO(days) {
    const d = new Date();
    d.setDate(d.getDate() + days);
    const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0, 10);
  }

  function seedState() {
    const projectId = uid("project");
    return {
      version: 1,
      activeProjectId: projectId,
      projects: [
        {
          id: projectId,
          name: t("Mon premier projet"),
          description: t("Un espace simple pour découper ton projet en étapes et suivre son avancement."),
          color: "#7c8cff",
          dueDate: plusDaysISO(14),
          createdAt: Date.now(),
          tasks: [
            {
              id: uid("task"),
              title: t("Définir les objectifs"),
              description: t("Écrire les résultats attendus et les limites du projet."),
              status: "done",
              priority: "high",
              dueDate: plusDaysISO(2),
              createdAt: Date.now() - 5000,
              checklist: [
                { id: uid("check"), text: t("Objectif principal"), done: true },
                { id: uid("check"), text: t("Contraintes"), done: true }
              ]
            },
            {
              id: uid("task"),
              title: t("Découper le travail"),
              description: t("Transformer le projet en petites étapes concrètes et vérifiables."),
              status: "progress",
              priority: "medium",
              dueDate: plusDaysISO(5),
              createdAt: Date.now() - 4000,
              checklist: [
                { id: uid("check"), text: t("Lister les grandes phases"), done: true },
                { id: uid("check"), text: t("Créer les tâches"), done: false },
                { id: uid("check"), text: t("Attribuer les priorités"), done: false }
              ]
            },
            {
              id: uid("task"),
              title: t("Préparer la validation"),
              description: t("Définir les critères qui permettent de considérer le projet terminé."),
              status: "review",
              priority: "low",
              dueDate: plusDaysISO(9),
              createdAt: Date.now() - 3000,
              checklist: []
            }
          ]
        }
      ]
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return window.FlowMobile ? {version:1,activeProjectId:null,projects:[]} : seedState();
      recoveryRaw = raw;
      const loaded = FlowDataModel.normalizeState(JSON.parse(raw), uid);
      recoveryRaw = null;
      return loaded;
    } catch (error) {
      storageReadError = error;
      showStorageError("La sauvegarde locale ne peut pas être chargée. Les données originales sont conservées. Exporte-les, puis importe une sauvegarde valide.");
      return {version: 1, activeProjectId: null, projects: []};
    }
  }

  function showStorageError(message) {
    storageMessageKey = message;
    refs.storageNoticeText.textContent = t(message);
    refs.storageNotice.classList.remove("hidden");
    document.querySelector("#exportRecoveryBtn").disabled = recoveryRaw == null;
    saveStatusKey = "Enregistrement indisponible";
    refs.saveStatus.textContent = t(saveStatusKey);
    refs.saveStatus.classList.add("save-error");
  }

  // State is immutable. Keep references, never duplicate attachment bodies.
  // Importing a backup or applying a remote workspace invalidates this history.
  const undoEdits = [], redoEdits = [];
  function historyButtons() {
    $("undoEdit").disabled = !undoEdits.length;
    $("redoEdit").disabled = !redoEdits.length;
    $("editHistory").hidden = !undoEdits.length && !redoEdits.length;
    refs.toastContainer.querySelector(".undo-toast")?.remove();
  }
  function stepHistory(redo = false) {
    if (modalContext || importPending || otherTab || taskDrag.busy || projectOrder.busy || studio.busy) return;
    const source = redo ? redoEdits : undoEdits;
    const target = redo ? undoEdits : redoEdits;
    const projects = source.at(-1);
    if (!projects) return;
    const previous = state.projects;
    const active = projects.some(p => p.id===state.activeProjectId);
    const activeProjectId = active ? state.activeProjectId : projects[0]?.id || null;
    if (!saveState({...state,projects,activeProjectId},false,"step")) return;
    source.pop();
    target.push(previous);
    studio.resetHistory();
    historyButtons();
    if (!active && !atHome) showHome();
    else render();
    toast(t(redo?"Modification rétablie":"Modification annulée"));
  }
  $("undoEdit").onclick = () => stepHistory();
  $("redoEdit").onclick = () => stepHistory(true);

  function saveState(next = state, replaceCorrupt = false, historyMode = "record") {
    if (otherTab) {
      toast(t("Un autre onglet a modifié Flow. Recharge la page avant de continuer."));
      return false;
    }
    if (storageReadError && !replaceCorrupt) {
      toast(t("Importe une sauvegarde valide pour rétablir l’enregistrement"));
      return false;
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      const changed = state.projects !== next.projects;
      if (changed && historyMode !== "step") {
        redoEdits.length = 0;
        if (replaceCorrupt || historyMode === "sync") undoEdits.length = 0;
        else {
          undoEdits.push(state.projects);
          if (undoEdits.length > 20) undoEdits.shift();
        }
        historyButtons();
      }
      state = next;
      if(changed) sync?.dirty();
      storageReadError = null;
      recoveryRaw = null;
      refs.storageNotice.classList.add("hidden");
      saveStatusKey = "Toutes les modifications sont enregistrées";
      refs.saveStatus.textContent = t(saveStatusKey);
      refs.saveStatus.classList.remove("save-error");
      return true;
    } catch (error) {
      console.error("ProjectFlow: impossible d’enregistrer les données locales.", error);
      showStorageError(error?.name === "QuotaExceededError"
        ? "Le stockage local est plein. Cette modification n’a pas été enregistrée ; tes données précédentes sont conservées. Exporte une sauvegarde avant de libérer de l’espace."
        : "Cette modification n’a pas pu être enregistrée. Tes données précédentes sont conservées ; le formulaire reste ouvert pour réessayer.");
      return false;
    }
  }

  function loadPrefs() {
    try {
      return FlowDataModel.normalizePrefs(JSON.parse(localStorage.getItem(PREFS_KEY) || "{}"));
    } catch {
      return FlowDataModel.normalizePrefs({});
    }
  }

  function savePrefs(next = prefs) {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(next));
      prefs = next;
      return true;
    } catch (error) {
      console.warn("Flow: préférences non enregistrées", error);
      toast(t("Les préférences n’ont pas pu être enregistrées"));
      return false;
    }
  }

  function getActiveProject() {
    if (atHome) return null;
    return state.projects.find(p => p.id === state.activeProjectId) || state.projects[0] || null;
  }

  function projectView(project) {
    try {
      const mode = localStorage.getItem("flow.view." + project.id);
      if (["columns","checklist","map","pages"].includes(mode)) return mode;
    } catch {}
    return project.kind === "shopping" ? "checklist" : project.kind === "notebook" ? "pages" : "columns";
  }

  function showPlanning(mode,initial) {
    if (!state.projects.length) return showHome();
    atHome = true;
    planning = mode;
    refs.sidebar.classList.remove("open");
    pocket.setSearch(false,false);
    render(initial);
    window.scrollTo(0,0);
  }

  function showHome() {
    planning = null;
    atHome = true;
    refs.sidebar.classList.remove("open");
    pocket.setSearch(false,false);
    render();
    window.scrollTo(0,0);
  }

  function setActiveProject(projectId, mode) {
    const project = state.projects.find(item => item.id === projectId);
    if (!project) return false;
    if (state.activeProjectId !== projectId && !saveState({...state,activeProjectId:projectId})) return false;
    atHome = false;
    planning = null;
    refs.sidebar.classList.remove("open");
    pocket.setSearch(false,false);
    view = mode || projectView(project);
    try { localStorage.setItem("flow.view." + projectId, view); } catch {}
    render();
    window.scrollTo(0,0);
    refs.board.scrollLeft = 0;
    return true;
  }

  function route() {
    const project = getActiveProject();
    return {id:project?.id || null, view:project ? view : planning};
  }

  function moveProject(id, targetId, after, keyboard = false) {
    if (id === targetId || importPending) return;
    const source = state.projects.findIndex(project => project.id === id);
    const target = state.projects.findIndex(project => project.id === targetId);
    if (source < 0 || target < 0) return;
    const position = target - Number(source < target) + Number(after);
    if (position === source) return;
    const projects = state.projects.slice();
    const [project] = projects.splice(source, 1);
    projects.splice(position, 0, project);
    if (!saveState({...state, projects})) return;
    renderProjects();
    const handle = refs.projectList.children[position].querySelector(".project-order-handle");
    handle?.focus({preventScroll: true});
    if (keyboard) handle?.scrollIntoView({block: "nearest"});
    toast(t("« {name} » déplacé en position {position} sur {total}.", {name: project.name, position: position + 1, total: projects.length}));
  }

  function escapeHtml(value = "") {
    return String(value).replace(/[&<>"']/g, char => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"})[char]);
  }

  function projectStats(project) {
    // Projects and tasks are replaced on edits; unchanged objects retain their cache.
    if (projectStatsCache.has(project)) return projectStatsCache.get(project);
    let done = 0;
    for (const task of project.tasks) {
      if (task.status === "done") done++;
    }
    const total = project.tasks.length;
    const stats = {total, done, progress: total ? Math.round(100 * done / total) : 0};
    projectStatsCache.set(project, stats);
    return stats;
  }

  function dueInfo(dateString) {
    const signature = `${i18n.locale}:${todayISO()}`;
    if (dueInfo.signature !== signature) {
      dueInfo.signature = signature;
      dueInfo.cache = new Map();
      dueInfo.today = new Date(`${todayISO()}T00:00:00Z`);
      dueInfo.formatter = new Intl.DateTimeFormat(i18n.locale, {day: "2-digit", month: "short", timeZone: "UTC"});
    }
    if (dueInfo.cache.has(dateString)) return dueInfo.cache.get(dateString);
    if (!dateString) return { label: "—", meta: t("aucune échéance"), overdue: false, days: null };
    // UTC calendar days avoid daylight-saving 23/25-hour day errors.
    const today = dueInfo.today;
    const date = new Date(`${dateString}T00:00:00Z`);
    if (Number.isNaN(date.getTime())) return { label: "—", meta: t("date invalide"), overdue: false, days: null };

    const days = Math.round((date - today) / 86400000);
    const label = dueInfo.formatter.format(date);

    let meta = "";
    if (days < 0) meta = t("{count} j de retard", {count: Math.abs(days)});
    else if (days === 0) meta = t("aujourd’hui");
    else if (days === 1) meta = t("demain");
    else meta = t("dans {count} jours", {count: days});

    const result = { label, meta, overdue: days < 0, days };
    if (dueInfo.cache.size >= 2048) dueInfo.cache.clear();
    dueInfo.cache.set(dateString, result);
    return result;
  }

  function priorityLabel(priority) {
    return { high: t("HAUTE"), medium: t("MOYENNE"), low: t("BASSE") }[priority] || t("MOYENNE");
  }

  function taskDescriptionPreview(text, maxLength = 260) {
    let preview = "";
    let whitespace = false;
    for (const char of String(text || "")) {
      if (/\s/.test(char)) { whitespace = preview.length > 0; continue; }
      if (whitespace) preview += " ";
      preview += char;
      whitespace = false;
      if (preview.length > maxLength) return `${preview.slice(0, maxLength).trimEnd()}…`;
    }
    return preview;
  }

  function formatCharacterCount(length) {
    return numberFormatter.format(length || 0);
  }

  function estimatePromptTokens(text) {
    const value = String(text || "");
    if (!value) return 0;
    return Math.max(1, Math.round(value.length / 4));
  }

  function updatePromptStats() {
    const textarea = refs.modalForm.querySelector("#taskDescriptionField");
    const counter = refs.modalForm.querySelector("#promptStats");
    if (!textarea || !counter) return;

    const value = textarea.value;
    const chars = value.length;
    let lines = chars ? 1 : 0;
    for (let i = value.indexOf("\n"); i !== -1; i = value.indexOf("\n", i + 1)) lines++;
    const tokens = estimatePromptTokens(value);

    counter.textContent = `${t(chars === 1 ? "{count} caractère" : "{count} caractères", {count: formatCharacterCount(chars)})} • ${t(lines === 1 ? "{count} ligne" : "{count} lignes", {count: formatCharacterCount(lines)})} • ≈ ${formatCharacterCount(tokens)} tokens`;
  }

  async function copyTaskPrompt() {
    const textarea = refs.modalForm.querySelector("#taskDescriptionField");
    if (!textarea) return;

    try {
      await navigator.clipboard.writeText(textarea.value);
      toast(t("Description copiée"));
    } catch {
      textarea.focus();
      textarea.select();
      let copied = false;
      try { copied = document.execCommand("copy"); } catch {}
      if (copied) {
        textarea.setSelectionRange(textarea.value.length, textarea.value.length);
        toast(t("Description copiée"));
      } else toast(t("Copie impossible. Utilise Ctrl+C sur le texte sélectionné."));
    }
  }

  function togglePromptFocusMode() {
    const modal = refs.modalBackdrop.querySelector(".modal");
    if (!modal) return;
    const enabled = modal.classList.toggle("prompt-focus-mode");
    const button = refs.modalForm.querySelector("#promptFocusBtn");
    if (button) button.textContent = enabled ? t("Réduire l’éditeur") : t("Plein écran");
    if (enabled) {
      requestAnimationFrame(() => refs.modalForm.querySelector("#taskDescriptionField")?.focus());
    }
  }

  async function updateWindowControls() {
    if (!isNeutralinoShell) return;
    // Windows may focus a restored WebView without emitting windowRestore.
    if (windowPaused && !await Neutralino.window.isMinimized()) {
      windowPaused = false;
      refs.html.dataset.paused = String(document.hidden);
      applyTheme();
    }
    const expanded = await Neutralino.window.isMaximized() || await Neutralino.window.isFullScreen();
    refs.nativeMaximizeBtn.classList.toggle("is-expanded", expanded);
    const label = expanded ? t("Restaurer la fenêtre") : t("Agrandir la fenêtre");
    refs.nativeMaximizeBtn.title = label;
    refs.nativeMaximizeBtn.setAttribute("aria-label", label);
  }

  let windowCommandPending = false;
  async function nativeCommand(command) {
    if (!isNativeShell) return false;

    if (isNeutralinoShell) {
      if (windowCommandPending) return false;
      windowCommandPending = true;
      try {
        if (command === "minimize") await Neutralino.window.minimize();
        else if (command === "maximize") {
          if (await Neutralino.window.isFullScreen()) await Neutralino.window.exitFullScreen();
          else if (await Neutralino.window.isMaximized()) await Neutralino.window.unmaximize();
          else await Neutralino.window.maximize();
          await updateWindowControls();
        }
        else if (command === "fullscreen") {
          if (await Neutralino.window.isFullScreen()) await Neutralino.window.exitFullScreen();
          else await Neutralino.window.setFullScreen();
          await updateWindowControls();
        }
        else if (command === "close") {
          if (modalContext && !closeModal()) return false;
          await Neutralino.app.exit();
        }
        return true;
      } catch (error) {
        console.warn("Flow native window command failed:", command, error);
        toast(t("La commande de fenêtre n’a pas pu être exécutée"));
        return false;
      } finally {
        windowCommandPending = false;
      }
    }

    return fetch(`http://127.0.0.1:${nativePort}/cmd/${encodeURIComponent(command)}?t=${Date.now()}`, {
      method: "GET", cache: "no-store", mode: "no-cors"
    }).then(() => true).catch(error => {
      console.warn("Flow legacy shell command failed:", command, error);
      return false;
    });
  }

  function themeMetaColor(baseTheme, tone) {
    const key = `${baseTheme}-${tone}`;
    return {
      "classic-dark": "#0e101c",
      "classic-light": "#f3f5f8",
      "peaceful-dark": "#162325",
      "peaceful-light": "#f4faf6",
      "cyberpunk-dark": "#06080b",
      "cyberpunk-light": "#eef3f2"
    }[key] || "#111318";
  }

  function applyTheme() {
    const baseTheme = prefs.baseTheme || "classic";
    const tone = prefs.tone === "light" ? "light" : "dark";
    const composite = `${baseTheme}-${tone}`;

    refs.html.dataset.ui = baseTheme;
    refs.html.dataset.tone = tone;
    refs.html.dataset.theme = composite;
    refs.html.dataset.effects = prefs.visualEffects === false ? "off" : "on";

    refs.themeButtons.forEach(button => {
      const active = button.dataset.themeChoice === baseTheme;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    });

    if (refs.toneSwitch) {
      const dark = tone === "dark";
      refs.toneSwitch.setAttribute("aria-checked", String(dark));
      refs.toneSwitch.setAttribute("aria-label", dark ? t("Passer en mode clair") : t("Passer en mode sombre"));
      refs.toneSwitch.title = dark ? t("Mode sombre — cliquer pour éclaircir") : t("Mode clair — cliquer pour assombrir");
    }

    if (refs.visualEffectsSwitch) {
      const enabled = prefs.visualEffects !== false;
      refs.visualEffectsSwitch.setAttribute("aria-checked", String(enabled));
      refs.visualEffectsSwitch.title = enabled ? t("Effets visuels activés") : t("Effets visuels désactivés");
    }

    if (appliedTheme !== composite) {
      document.querySelector('meta[name="theme-color"]')?.setAttribute("content", themeMetaColor(baseTheme, tone));
      appliedTheme = composite;
    }

    FlowScenery.apply(baseTheme);
  }

  function render(initialProject) {
    taskDrag.cancel();
    i18n.setLanguage(prefs.language);
    if (appliedLanguage !== i18n.locale) {
      i18n.applyStatic(document);
      numberFormatter = new Intl.NumberFormat(i18n.locale);
      appliedLanguage = i18n.locale;
      if (isNeutralinoShell) updateWindowControls().catch(console.warn);
    }
    renderedDay = todayISO();
    window.FlowUpdates?.render();
    sync?.render();
    document.querySelector("#languageSelect").value = prefs.language || "auto";
    refs.saveStatus.textContent = t(saveStatusKey);
    if (storageMessageKey) refs.storageNoticeText.textContent = t(storageMessageKey);
    if (isNeutralinoShell) document.title = "Flow";
    else if (!isNativeShell) document.title = t("Flow — Gestionnaire de projets local");
    applyTheme();
    renderProjects();

    const project = getActiveProject();
    refs.html.classList.toggle("no-projects", !state.projects.length);
    refs.html.classList.toggle("at-home", !project);
    refs.workspace.classList.toggle("hidden", !project);
    if (!state.projects.length) planning = null;
    refs.emptyState.classList.toggle("hidden", !!project || !!planning);
    $("planner").hidden = !planning;
    $("plannerBtn").setAttribute("aria-pressed",!!planning);
    if (navigation) queueMicrotask(navigation.track);

    const previous = refs.workspace.dataset.active;
    if (previous !== project?.id) {
      if (previous && $("ideaText").value && state.projects.some(p => p.id === previous)) quickDrafts.set(previous,$("ideaText").value);
      $("ideaText").value = quickDrafts.get(project?.id) || "";
      quickDrafts.delete(project?.id);
      if (project) {
        refs.workspace.dataset.active = project.id;
        view = projectView(project);
      } else delete refs.workspace.dataset.active;
      refs.searchInput.value = "";
      refs.priorityFilter.value = "all";
    }
    if (!project) {
      clearTimeout(searchTimer);
      studio.render(null,[]);
      pocket.update(null);
      workspace.checklist(null);
      if (planning) planner.render(planning,initialProject);
      else workspace.home();
      refs.breadcrumbProject.textContent = t(planning?"Planning":"Mon espace");
      refs.board.replaceChildren();
      $("pages").replaceChildren();
      boardCards.clear();
      boardIdentity = "";
      return;
    }
    refs.breadcrumbProject.textContent = refs.projectTitle.textContent = project.name;
    refs.projectDescription.textContent = project.description;
    renderBoard(project);
  }

  function renderProjects() {
    refs.projectCountBadge.textContent = String(state.projects.length);

    if (!state.projects.length) {
      const markup = `<div class="empty-column">${t("Aucun projet pour le moment.")}</div>`;
      if (renderProjects.markup !== markup) refs.projectList.innerHTML = markup;
      renderProjects.markup = markup;
      return;
    }

    const markup = state.projects.map(project => {
      const progress = projectStats(project).progress;
      const taskCount = project.tasks.length;
      return `
        <div class="project-row" data-project-row="${escapeHtml(project.id)}">
        <button class="project-nav-item ${!atHome && project.id === state.activeProjectId ? "active" : ""}" data-project-id="${escapeHtml(project.id)}" type="button" aria-current="${!atHome && project.id === state.activeProjectId ? "true" : "false"}">
          <span class="project-nav-dot" style="background:${escapeHtml(project.color || COLORS[0])}"></span>
          <span class="project-nav-copy">
            <span class="project-nav-title">${escapeHtml(project.name)}</span>
            <span class="project-nav-meta">${project.kind === "notebook" ? t(project.pages?.length === 1 ? "{count} page" : "{count} pages",{count:project.pages?.length || 0}) :
              project.kind === "shopping" ? t("{done} sur {total}",{done:projectStats(project).done,total:taskCount}) :
              t(taskCount === 1 ? "{count} tâche" : "{count} tâches", {count:taskCount})}</span>
          </span>
          <span class="project-nav-progress">${project.kind === "notebook" ? icon("page") : progress+"%"}</span>
        </button>
        ${state.projects.length > 1 ? `<button class="project-order-handle" type="button"
          aria-label="${escapeHtml(t("Déplacer le projet {name}", {name: project.name}))}"
          title="${escapeHtml(t("Glisser pour déplacer, ou utiliser ↑ et ↓"))}">
          <span aria-hidden="true"></span>
        </button>` : ""}
        </div>
      `;
    }).join("");
    if (renderProjects.markup !== markup) {
      projectOrder.cancel();
      refs.projectList.innerHTML = markup;
    }
    renderProjects.markup = markup;
  }

  function renderBoard(project) {
    clearTimeout(searchTimer);
    const query = FlowWorkspace.fold(refs.searchInput.value.trim());
    const priority = refs.priorityFilter.value;
    const columns = view === "columns", list = view === "checklist", notes = view === "pages";
    refs.workspace.dataset.view = view;
    for (const button of $("viewTabs").querySelectorAll("[data-view]")) {
      button.setAttribute("aria-pressed",button.dataset.view === view);
    }
    refs.board.classList.toggle("hidden",!columns);
    $("projectChecklist").hidden = !list;
    $("pages").hidden = !notes;
    refs.priorityFilter.hidden = notes;
    const tasks = notes ? [] : project.tasks.filter(task =>
      (priority === "all" || task.priority === priority) && FlowWorkspace.matches(task,query));
    const groups = columns ? Object.fromEntries(STATUSES.map(status => [status.id, []])) : null;
    if (columns) for (const task of tasks) groups[task.status].push(task);
    pocket.update(project,groups);
    workspace.mirrors(columns || list ? project : null,query,priority);
    studio.render(project,tasks,view === "map");
    workspace.checklist(list ? project : null,tasks);
    if (notes) pages.render(project,query);
    else if ($("pages").childElementCount) $("pages").replaceChildren();
    if (!columns) {
      if(boardIdentity){boardIdentity="";boardCards.clear();refs.board.replaceChildren();}
      return;
    }
    refs.board.dataset.largeBoard = String(project.tasks.length >= 200);
    const identity = JSON.stringify([project.id, i18n.locale, pocket?.compact]);
    if (boardIdentity !== identity) {
      boardCards.clear();
      boardIdentity = identity;
      refs.board.innerHTML = STATUSES.map(status => `
        <section class="kanban-column" data-status="${status.id}">
          <header class="column-header">
            <div class="column-heading">
              <span class="column-dot" style="background:${status.color}"></span>
              <span class="column-title">${status.label}</span>
              <span class="column-count">0</span>
            </div>
            <button class="column-add" type="button" data-add-status="${status.id}" title="${escapeHtml(t("Ajouter une tâche"))}" aria-label="${escapeHtml(t("Ajouter une tâche dans {status}", {status: status.label}))}">＋</button>
          </header>
          <div class="column-body" data-drop-status="${status.id}"></div>
        </section>
      `).join("");
    }
    const day = todayISO();
    const focusedCard = document.activeElement?.closest(".task-card");
    const focusedId = focusedCard?.dataset.taskId;
    const visible = new Set();
    const template = document.createElement("template");
    for (const status of STATUSES) {
      const column = refs.board.querySelector(`[data-status="${status.id}"]`);
      const body = column.querySelector(".column-body");
      const tasks = groups[status.id];
      const count = column.querySelector(".column-count");
      if (count.textContent !== String(tasks.length)) count.textContent = String(tasks.length);
      let cursor = body.firstElementChild;
      for (const task of tasks) {
        visible.add(task.id);
        let record = boardCards.get(task.id);
        if (!record || record.task !== task || record.day !== day) {
          if (record) {
            if (record.node === cursor) cursor = cursor.nextElementSibling;
            record.node.remove();
          }
          template.innerHTML = renderTaskCard(task);
          record = {task, day, node: template.content.firstElementChild};
          boardCards.set(task.id, record);
        }
        if (record.node === cursor) cursor = cursor.nextElementSibling;
        else body.insertBefore(record.node, cursor);
      }
      // Remove replaced cards and filtered cards after reconciling the desired order.
      while (cursor) {
        const next = cursor.nextElementSibling;
        cursor.remove();
        cursor = next;
      }
      if (!tasks.length) {
        const empty = document.createElement("div");
        empty.className = "empty-column";
        empty.innerHTML = refs.searchInput.value.trim() || refs.priorityFilter.value !== "all"
          ? t("Aucune tâche ne correspond aux filtres.") : t("Dépose une tâche ici<br>ou utilise ＋");
        body.appendChild(empty);
      }
    }
    for (const id of boardCards.keys()) if (!visible.has(id)) boardCards.delete(id);
    pocket?.list?.();
    if (focusedId && !focusedCard.isConnected) boardCards.get(focusedId)?.node.querySelector(".task-menu")?.focus({preventScroll:true});
  }

  function renderTags(task) {
    if (!task.tags?.length) return "";
    return `<div class="task-tags">${task.tags.map(tag => {
      const color = COLORS[Array.from(tag).reduce((sum,c) => sum+c.codePointAt(0),0) % COLORS.length];
      return `<span style="--label:${color}">${escapeHtml(tag)}</span>`;
    }).join("")}</div>`;
  }

  function renderTaskCard(task) {
    if (pocket?.compact) return pocket.card(task);
    const checklistTotal = task.checklist?.length || 0;
    const checklistDone = task.checklist?.filter(i => i.done).length || 0;
    const due = dueInfo(task.dueDate);
    const dueLabel = due.days === null ? null : due.label;

    return `
      <article class="task-card" draggable="false" data-task-id="${escapeHtml(task.id)}">
        <div class="task-topline">
          <button type="button" class="card-check" role="checkbox" aria-checked="${task.status==="done"}" aria-label="${escapeHtml(task.title)}">${icon("check")}</button>
          <span class="touch-grip" aria-hidden="true">⠿</span><h3 class="task-title">${escapeHtml(task.title)}</h3>
          <button class="task-menu" type="button" title="${escapeHtml(t("Modifier"))}" aria-label="${escapeHtml(t("Modifier {title}", {title: task.title}))}">•••</button>
        </div>
        ${task.description ? `<p class="task-description">${escapeHtml(cachedPreview(task))}</p>` : ""}
        ${renderTags(task)}
        <div class="task-badges">
          ${task.description?.length >= 1000 ? `<span class="badge prompt-size">PROMPT ${formatCharacterCount(task.description.length)}</span>` : ""}
          ${task.owner?`<span class="badge">${escapeHtml(task.owner)}</span>`:""}
          <span class="badge priority-${escapeHtml(task.priority)}">${priorityLabel(task.priority)}</span>
          ${task.attachments?.length ? `<span class="badge">${t(task.attachments.length === 1 ? "{count} fichier" : "{count} fichiers", {count: formatCharacterCount(task.attachments.length)})}</span>` : ""}
          ${dueLabel ? `<span class="badge ${due.overdue && task.status !== "done" ? "overdue" : ""}">◷ ${dueLabel}</span>` : ""}
          ${checklistTotal ? `<span class="badge">✓ ${checklistDone}/${checklistTotal}</span>` : ""}
        </div>
      </article>
    `;
  }

  function cachedPreview(task) {
    if (!previewCache.has(task)) previewCache.set(task, taskDescriptionPreview(task.description));
    return previewCache.get(task);
  }

  function moveTask(taskId, newStatus, drop) {
    const project = getActiveProject();
    const task = project?.tasks.find(t => t.id === taskId);
    if (!task || !STATUSES.some(s => s.id === newStatus)) return;
    const moved = FlowWorkspace.withStatus(task,newStatus);
    let tasks;
    if (drop) {
      tasks = project.tasks.filter(item => item !== task);
      const target = tasks.findIndex(item => item.id === drop.before);
      const last = tasks.findLastIndex(item => item.status === newStatus);
      const index = target >= 0 ? target : last >= 0 ? last+1 : tasks.length;
      tasks.splice(index,0,moved);
      if (tasks.every((item,i) => item === project.tasks[i])) return;
    } else {
      if (task === moved) return;
      tasks = project.tasks.map(item => item === task ? moved : item);
    }
    if (!saveProject({...project,tasks})) return;
    render();
    if (moved !== task) toast(t("Tâche déplacée vers « {status} »", {status: STATUSES.find(s => s.id === newStatus).label}));
  }

  function createCollection(kind,name,contents={}) {
    const project = {id:uid("project"),kind,name,description:"",color:kind==="shopping"?"#54d6a0":"#b77cff",
      dueDate:"",createdAt:Date.now(),tasks:[],...contents};
    if (!saveState({...state,projects:[...state.projects,project],activeProjectId:project.id})) return false;
    setActiveProject(project.id);
    return true;
  }

  function createList() {
    if (importPending || modalContext) return;
    const names = new Set(state.projects.map(p => p.name));
    const base = t("Courses");
    let name = base;
    for (let i=2;names.has(name);i++) name = base+" "+i;
    if (createCollection("shopping",name)) $("ideaText").focus();
  }

  function openPage(id, standalone=false) {
    if (importPending || (modalContext && !closeModal())) return;
    const project = standalone ? state.projects.find(p => p.kind === "notebook" && p.inbox === true) : getActiveProject();
    const page = project?.pages?.find(item => item.id === id);
    if (id && !page) return;
    refs.sidebar.classList.remove("open");
    modalContext = {type:"page",id};
    refs.modalTitle.textContent = t(page ? "Modifier la page" : standalone ? "Nouvelle note" : "Nouvelle page");
    refs.modalKicker.textContent = project?.name || t("Mes notes");
    function commit(list) {
      if (project) {
        if (!saveProject({...project,pages:list})) return;
        closeModal(true);
        if (!page) setActiveProject(project.id,"pages");
        else render();
        if (list.length < (project.pages?.length || 0)) toast(t("Page supprimée"),true);
      } else if (createCollection("notebook",t("Mes notes"),{pages:list,inbox:true})) closeModal(true);
    }
    const list = project?.pages || [];
    pages.edit(page, fields => {
      const updated = {...(page || {id:uid("page"),createdAt:Date.now()}),...fields};
      if (page && (page.title!==updated.title || page.body!==updated.body)) {
        const version = {savedAt:Date.now(),title:page.title,body:page.body};
        updated.revisions = [version,...(page.revisions || [])].slice(0,10);
      }
      commit(page ? list.map(item => item === page ? updated : item) : [updated,...list]);
    }, () => commit(list.filter(item => item !== page)),list);
    showModal(page ? "#pageText" : "#pageName");
  }

  function fromTemplate(source) {
    const name = prompt(t("Nom de la copie sans dates ni progression"),t("Copie · ")+source.name);
    if (!name?.trim()) return;
    const project = FlowProductivity.fromTemplate(source,name.trim().slice(0,80),uid);
    if (saveState({...state,projects:[...state.projects,project],activeProjectId:project.id})) {
      setActiveProject(project.id,view);
    }
  }

  function openProjectModal(projectId = null) {
    if (importPending) return;
    if (modalContext && !closeModal()) return;
    const existing = projectId ? state.projects.find(p => p.id === projectId) : null;
    modalContext = { type: "project", id: existing?.id || null };
    refs.modalKicker.textContent = existing ? t("MODIFIER LE PROJET") : t("NOUVEAU PROJET");
    refs.modalTitle.textContent = existing ? t("Paramètres du projet") : t("Créer un projet");

    refs.modalForm.innerHTML = `
      <div class="form-field">
        <label for="projectNameField">${t("NOM DU PROJET")}</label>
        <input id="projectNameField" name="name" maxlength="80" required value="${escapeHtml(existing?.name || "")}" placeholder="${escapeHtml(t("Ex. EternalZ, Portfolio, Formation…"))}" />
      </div>

      ${existing ? "" : `<div class="form-field">
        <label for="startView">${t("Vue initiale")}</label>
        <select id="startView" name="startView">
          <option value="columns">${t("Tâches")}</option>
          <option value="checklist">${t("Checklist")}</option>
          <option value="pages">${t("Pages")}</option>
          <option value="map">${t("Canevas")}</option>
        </select>
      </div>`}
      <div class="form-field">
        <label for="projectDescriptionField">${t("DESCRIPTION")}</label>
        <textarea id="projectDescriptionField" name="description" maxlength="400" placeholder="${escapeHtml(t("Une phrase pour résumer l’objectif du projet."))}">${escapeHtml(existing?.description || "")}</textarea>
      </div>

      <div class="form-grid">
        <div class="form-field">
          <label for="projectDueDateField">${t("DEADLINE")}</label>
          <input id="projectDueDateField" name="dueDate" type="date" max="9999-12-31" value="${escapeHtml(existing?.dueDate || "")}" />
        </div>
        <div class="form-field">
          <label>${t("COULEUR")}</label>
          <input type="hidden" name="color" id="projectColorField" value="${escapeHtml(existing?.color || COLORS[0])}" />
          <div class="color-palette">
            ${COLORS.map(color => `<button type="button" class="color-chip ${(existing?.color || COLORS[0]) === color ? "selected" : ""}" data-color="${color}" style="background:${color}" aria-label="${escapeHtml(t("Choisir {color}", {color}))}"></button>`).join("")}
          </div>
        </div>
      </div>

      <details id="rules"></details>
      <div class="modal-actions">
        <span class="form-hint">${t("Les modifications sont enregistrées localement.")}</span>
        <div class="modal-actions-right">
          <button type="button" class="ghost-button" data-modal-cancel>${t("Annuler")}</button>
          <button type="submit" class="primary-button">${existing ? t("Enregistrer") : t("Créer le projet")}</button>
        </div>
      </div>
    `;

    refs.modalForm.querySelectorAll("[data-color]").forEach(btn => {
      btn.addEventListener("click", () => {
        refs.modalForm.querySelector("#projectColorField").value = btn.dataset.color;
        refs.modalForm.querySelectorAll("[data-color]").forEach(b => b.classList.toggle("selected", b === btn));
      });
    });

    refs.modalForm.querySelector("[data-modal-cancel]").addEventListener("click", closeModal);
    modalContext.rules = productivity.rules(existing);
    refs.modalForm.onsubmit = submitProjectForm;
    showModal("#projectNameField");
  }

  function submitProjectForm(event) {
    event.preventDefault();
    if (modalContext?.id && formSnapshot() === modalSnapshot) { closeModal(true); return; }
    const fd = new FormData(event.currentTarget);
    const name = String(fd.get("name") || "").trim();
    if (!name) { refs.modalForm.querySelector("#projectNameField").setCustomValidity(t("Saisis un nom de projet.")); refs.modalForm.reportValidity(); return; }

    const fields = {name, description: String(fd.get("description") || "").trim(), dueDate: String(fd.get("dueDate") || ""), color: String(fd.get("color") || COLORS[0])};
    const editing = Boolean(modalContext?.id);
    const rules = modalContext.rules();
    if (rules.length || editing && getActiveProject()?.rules) fields.rules = rules;
    if (modalContext?.id) {
      const project = state.projects.find(p => p.id === modalContext.id);
      if (!project) return;
      if (!saveProject({...project, ...fields})) return;
    } else {
      const project = {
        id: uid("project"),
        ...fields,
        createdAt: Date.now(),
        tasks: []
      };
      if (!saveState({...state, projects: [...state.projects, project], activeProjectId: project.id})) return;
    }

    closeModal(true);
    if (editing) render();
    else setActiveProject(state.activeProjectId,fd.get("startView"));
    toast(editing ? t("Projet mis à jour") : t("Projet créé"));
  }

  function editBatch(rows,key,value) {
    if (modalContext || importPending || !["status","priority","owner","tag","dueDate"].includes(key)) return false;
    if (key==="dueDate" && rows.some(({task})=>task.startDate && task.startDate>value)) {
      alert(t("Le début doit précéder l’échéance."));
      return false;
    }
    const selected = new Set(rows.map(({task})=>task));
    const day = todayISO();
    const projects = state.projects.map(project=>{
      let changed = false;
      const tasks = project.tasks.map(task=>{
        if (!selected.has(task) || task[key]===value || key==="tag" && task.tags?.includes(value)) return task;
        changed = true;
        if (key==="status") return FlowWorkspace.withStatus(task,value);
        if (key==="tag") return {...task,tags:[...(task.tags||[]),value]};
        return {...task,[key]:value};
      });
      return changed ? FlowProductivity.automate(project,{...project,tasks},day,uid,studio.append) : project;
    });
    if (projects.every((project,i)=>project===state.projects[i])) {
      toast(t("Aucune tâche modifiée"));
      return false;
    }
    if (!saveState({...state,projects})) return false;
    render();
    toast(t("Tâches mises à jour"),true);
    return true;
  }

  function saveProject(project) {
    const previous = state.projects.find(p => p.id===project.id);
    project = FlowProductivity.automate(previous,project,todayISO(),uid,studio.append);
    return saveState({...state, projects: state.projects.map(item => item.id === project.id ? project : item)});
  }

  function openTaskModal(taskId = null, defaultStatus = "todo", point = null, project = getActiveProject(), date = "") {
    if (importPending) return;
    if (modalContext && !closeModal()) return;
    if (!project) return;
    const existing = taskId ? project.tasks.find(t => t.id === taskId) : null;

    studio.setPoint(point);
    modalContext = { type: "task", id: existing?.id || null, projectId: project.id };
    refs.modalKicker.textContent = existing ? t("MODIFIER LA TÂCHE") : t("NOUVELLE TÂCHE");
    refs.modalTitle.textContent = existing ? t("Détails de la tâche") : t("Créer une tâche");

    if (project !== getActiveProject()) refs.modalTitle.textContent += " · " + project.name;
    const checklist = existing?.checklist?.length ? existing.checklist : [];

    refs.modalForm.innerHTML = `
      <div class="form-field">
        <label for="taskTitleField">${t("TITRE")}</label>
        <input id="taskTitleField" name="title" maxlength="120" required value="${escapeHtml(existing?.title || "")}" placeholder="${escapeHtml(t("Ex. Créer l’interface principale"))}" />
      </div>

      <div class="form-field prompt-field">
        <div class="prompt-field-header">
          <label for="taskDescriptionField">${t("DESCRIPTION / PROMPT COMPLET")}</label>
          <div class="prompt-tools">
            <button type="button" class="ghost-button compact prompt-tool-button" id="copyPromptBtn">${t("Copier")}</button>
            <button type="button" class="ghost-button compact prompt-tool-button" id="promptFocusBtn">${t("Plein écran")}</button>
          </div>
        </div>
        <textarea id="taskDescriptionField" class="long-prompt-textarea" name="description" placeholder="${escapeHtml(t("Colle ici un prompt complet, des spécifications, du code, des notes très longues… Il n’y a plus de limite courte de caractères."))}">${escapeHtml(existing?.description || "")}</textarea>
        <div class="prompt-meta-row">
          <span id="promptStats" class="form-hint">${t("0 caractères")}</span>
          <span class="form-hint">${t("Le Kanban n’affiche qu’un aperçu ; le texte complet reste conservé dans la tâche.")}</span>
        </div>
      </div>

      <div class="form-grid">
        <div class="form-field">
          <label for="taskStatusField">${t("ÉTAPE")}</label>
          <select id="taskStatusField" name="status">
            ${STATUSES.map(s => `<option value="${s.id}" ${(existing?.status || defaultStatus) === s.id ? "selected" : ""}>${s.label}</option>`).join("")}
          </select>
        </div>

        <div class="form-field">
          <label for="taskPriorityField">${t("PRIORITÉ")}</label>
          <select id="taskPriorityField" name="priority">
            <option value="high" ${(existing?.priority || "medium") === "high" ? "selected" : ""}>${t("Haute")}</option>
            <option value="medium" ${(existing?.priority || "medium") === "medium" ? "selected" : ""}>${t("Moyenne")}</option>
            <option value="low" ${(existing?.priority || "medium") === "low" ? "selected" : ""}>${t("Basse")}</option>
          </select>
        </div>
      </div>

      <div class="form-field">
        <label for="taskDueDateField">${t("Échéance")}</label>
        <input id="taskDueDateField" name="dueDate" type="date" max="9999-12-31" value="${escapeHtml(existing?.dueDate || date)}" />
      </div>

      <div class="form-field">
        <label for="taskTags">${t("Étiquettes")}</label>
        <input id="taskTags" name="tags" placeholder="${t("Sépare les étiquettes par des virgules")}" value="${escapeHtml((existing?.tags || []).join(", "))}">
      </div>
      <details class="advanced" id="taskPlanning" ${existing?.startDate||existing?.owner||existing?.repeat?"open":""}>
        <summary>${t("Début, responsable et répétition")}</summary>
        <div class="form-grid">
          <div class="form-field"><label for="taskStart">${t("Début")}</label>
            <input id="taskStart" type="date" max="9999-12-31" name="startDate" value="${escapeHtml(existing?.startDate || "")}"></div>
          <div class="form-field"><label for="taskOwner">${t("Responsable")}</label>
            <input id="taskOwner" name="owner" value="${escapeHtml(existing?.owner || "")}"></div>
        </div>
        <div class="form-field"><label for="taskRepeat">${t("Recréer la tâche une fois terminée")}</label>
          <select id="taskRepeat" name="repeat">
            ${[["","Jamais"],["daily","Chaque jour"],["weekly","Chaque semaine"],["monthly","Chaque mois"]].map(([value,label])=>
              `<option value="${value}" ${existing?.repeat===value?"selected":""}>${t(label)}</option>`).join("")}
          </select>
        </div>
      </details>
      <details id="customFields"></details>
      ${workspace.mirrorField(project,existing)}
      <section id="attachmentEditor" class="form-field attachment-editor" aria-labelledby="attachmentHeading">
        <div class="attachment-header">
          <span id="attachmentHeading">${t("Pièces jointes")}</span>
          <div class="attachment-actions">
            <label class="ghost-button compact file-label attachment-picker">
              <span>${t("Ajouter des fichiers")}</span>
              <input type="file" multiple aria-label="${escapeHtml(t("Ajouter des fichiers"))}" />
            </label>
            <button type="button" class="ghost-button compact" data-paste-attachment>${t("Coller")}</button>
            <button type="button" class="ghost-button compact" data-copy-attachments hidden>${t("Copier tout")}</button>
          </div>
        </div>
        <p class="form-hint">${t("Dépose des fichiers ici ou colle une image avec Ctrl+V. 25 Mo par fichier.")}</p>
        <ul class="attachment-list"></ul>
      </section>

      <div class="form-field">
        <label>${t("CHECKLIST / SOUS-ÉTAPES")}</label>
        <div id="checklistEditor" class="checklist-editor">
          ${checklist.map(renderChecklistEditRow).join("")}
        </div>
        <button type="button" class="ghost-button add-check-item" id="addChecklistBtn">${t("＋ Ajouter une sous-étape")}</button>
        <span class="form-hint">${t("La progression de la tâche utilise automatiquement cette checklist.")}</span>
      </div>

      <div class="modal-actions">
        <div>
          ${existing ? `<button type="button" class="danger-button" id="deleteTaskBtn">${t("Supprimer")}</button>` : ""}
        </div>
        <div class="modal-actions-right">
          <button type="button" class="ghost-button" data-modal-cancel>${t("Annuler")}</button>
          <button type="submit" class="primary-button">${existing ? t("Enregistrer") : t("Créer la tâche")}</button>
        </div>
      </div>
    `;

    refs.modalForm.querySelector("[data-modal-cancel]").addEventListener("click", closeModal);
    modalContext.fields = productivity.fields(project,existing);
    if (!planning && project.kind === "shopping" && view === "checklist") {
      refs.modalTitle.textContent = t(existing ? "Modifier l’article" : "Ajouter un article");
      const details = document.createElement("details");
      details.className = "item-options";
      details.innerHTML = `<summary>${t("Plus de détails")}</summary>`;
      for (const field of refs.modalForm.querySelectorAll(":scope > :not(:first-child,.modal-actions)")) details.append(field);
      refs.modalForm.querySelector(".modal-actions").before(details);
    }
    refs.modalForm.querySelector("#addChecklistBtn").addEventListener("click", () => addChecklistRow());
    refs.modalForm.querySelector("#deleteTaskBtn")?.addEventListener("click", () => deleteTask(existing.id));
    refs.modalForm.querySelector("#copyPromptBtn")?.addEventListener("click", copyTaskPrompt);
    refs.modalForm.querySelector("#promptFocusBtn")?.addEventListener("click", togglePromptFocusMode);
    refs.modalForm.querySelector("#taskDescriptionField").addEventListener("input", updatePromptStats);
    refs.modalForm.querySelector("#checklistEditor").addEventListener("click", event => {
      const button = event.target.closest(".remove-check-item");
      button?.closest(".checklist-row")?.remove();
    });
    refs.modalForm.onsubmit = submitTaskForm;
    attachmentEditor = window.FlowAttachmentEditor.mount(refs.modalForm.querySelector("#attachmentEditor"), existing?.attachments || [], t, toast);
    updatePromptStats();
    showModal("#taskTitleField");
  }

  function renderChecklistEditRow(item) {
    const id = item?.id || uid("check");
    return `
      <div class="checklist-row" data-check-id="${escapeHtml(id)}">
        <input type="checkbox" class="check-done" ${item?.done ? "checked" : ""} aria-label="${escapeHtml(t("Sous-étape terminée"))}" />
        <input type="text" class="check-text" maxlength="140" value="${escapeHtml(item?.text || "")}" placeholder="${escapeHtml(t("Sous-étape…"))}" />
        <details class="check-plan" ${item?.owner||item?.dueDate?"open":""}>
          <summary aria-label="${t("Planifier la sous-étape")}">${icon("calendar")}</summary>
          <div><input class="check-owner" placeholder="${t("Responsable")}" aria-label="${t("Responsable")}" value="${escapeHtml(item?.owner || "")}">
            <input type="date" max="9999-12-31" class="check-date" aria-label="${t("Échéance")}" value="${escapeHtml(item?.dueDate || "")}"></div>
        </details>
        <button type="button" class="remove-check-item" title="${escapeHtml(t("Supprimer"))}" aria-label="${escapeHtml(t("Supprimer la sous-étape"))}">×</button>
      </div>
    `;
  }

  function addChecklistRow() {
    const editor = refs.modalForm.querySelector("#checklistEditor");
    editor.insertAdjacentHTML("beforeend", renderChecklistEditRow({ id: uid("check"), text: "", done: false }));
    editor.lastElementChild?.querySelector(".check-text")?.focus();
  }

  function collectChecklist() {
    return [...refs.modalForm.querySelectorAll(".checklist-row")]
      .map(row => ({
        id: row.dataset.checkId || uid("check"),
        text: row.querySelector(".check-text").value.trim(),
        done: row.querySelector(".check-done").checked,
        ...(row.querySelector(".check-date").value ? {dueDate:row.querySelector(".check-date").value} : {}),
        ...(row.querySelector(".check-owner").value.trim() ? {owner:row.querySelector(".check-owner").value.trim()} : {})
      }))
      .filter(item => item.text);
  }

  async function submitTaskForm(event) {
    event.preventDefault();
    if (taskSavePending || attachmentEditor?.pending || !attachmentEditor) return;
    if (modalContext?.id && formSnapshot() === modalSnapshot) { closeModal(true); return; }
    const project = state.projects.find(item => item.id === modalContext?.projectId);
    if (!project) return;
    const editingTask = project.tasks.find(task => task.id === modalContext.id);
    const fd = new FormData(event.currentTarget);
    const title = String(fd.get("title") || "").trim();
    if (!title) { refs.modalForm.querySelector("#taskTitleField").setCustomValidity(t("Saisis un titre de tâche.")); refs.modalForm.reportValidity(); return; }

    const data = {
      title,
      description: String(fd.get("description") || ""),
      status: String(fd.get("status") || "todo"),
      priority: String(fd.get("priority") || "medium"),
      dueDate: String(fd.get("dueDate") || ""),
      checklist: collectChecklist()
    };
    for (const key of ["owner","startDate","repeat"]) {
      const value = String(fd.get(key) || "").trim();
      if (value || editingTask?.[key]) data[key] = value;
    }
    if (data.startDate && data.dueDate && data.startDate>data.dueDate) {
      $("taskPlanning").open=true;
      $("taskStart").setCustomValidity(t("Le début doit précéder l’échéance."));
      $("taskStart").reportValidity();
      return;
    }
    const mirrorTo = fd.getAll("mirrorTo");
    if (mirrorTo.length || editingTask?.mirrorTo) data.mirrorTo = mirrorTo;
    const fields = modalContext.fields();
    if (fields.length || editingTask?.fields) data.fields = fields;
    const enteredTags = String(fd.get("tags") || "");
    const tags = enteredTags === editingTask?.tags?.join(", ") ? editingTask.tags :
      [...new Set(enteredTags.split(",").map(tag => tag.trim()).filter(Boolean))];
    if (tags.length || editingTask?.tags) data.tags = tags;
    const editor = attachmentEditor;
    if (editor.items.length || editingTask?.attachments) {
      data.attachments = editor.items.slice();
    }

    if (data.status === "done") {
      if (editingTask?.status !== "done") {
        data.beforeDone = {status:editingTask?.status || "todo",unchecked:data.checklist.filter(item=>!item.done).map(item=>item.id)};
      }
      data.checklist.forEach(i => i.done = true);
    } else if (editingTask?.beforeDone) {
      if (JSON.stringify(data.checklist) === JSON.stringify(editingTask.checklist)) {
        data.checklist = FlowWorkspace.withStatus(editingTask,data.status).checklist;
      }
      data.beforeDone = undefined;
    }

    taskSavePending = true;
    const panel = refs.modalForm.querySelector("#attachmentEditor");
    const submit = refs.modalForm.querySelector('[type="submit"]');
    panel.inert = refs.modalForm.inert = submit.disabled = true;
    try {
      const write = editor.save();
      if (write) await write;
    } catch (error) {
      console.error("Flow: attachments could not be saved", error);
      toast(t("Impossible d’enregistrer les pièces jointes. Réessaie ou libère de l’espace."));
      return;
    } finally {
      panel.inert = refs.modalForm.inert = submit.disabled = taskSavePending = false;
    }

    if (modalContext?.id) {
      if (!editingTask) return;
      if (!saveProject({...project, tasks: project.tasks.map(item => item === editingTask ? {...item, ...data} : item)})) return;
    } else {
      if (!saveProject(studio.add(project, {
        id: uid("task"),
        createdAt: Date.now(),
        ...data
      }))) return;
      refs.searchInput.value=""; refs.priorityFilter.value="all";
    }

    const editing = Boolean(modalContext?.id);
    closeModal(true);
    render();
    toast(editing ? t("Tâche mise à jour") : t("Tâche créée"));
  }

  function deleteTask(taskId) {
    if (taskSavePending) return;
    const project = state.projects.find(item => item.id === modalContext?.projectId);
    const task = project?.tasks.find(t => t.id === taskId);
    if (!task) return;
    if (!confirm(t("Supprimer la tâche « {title} » ?", {title: task.title}))) return;
    const next={...project, tasks: project.tasks.filter(t => t.id !== taskId)};
    if(project.links)next.links=project.links.filter(l=>l.from!==taskId&&l.to!==taskId);
    if (!saveProject(next)) return;
    studio.resetHistory();
    closeModal(true);
    render();
    toast(t("Tâche supprimée"),true);
  }

  function deleteProject() {
    const project = getActiveProject();
    if (!project) return;
    if (!confirm(t("Supprimer le projet « {name} » et toutes ses tâches ?", {name: project.name}))) return;

    const projects = state.projects.filter(p => p.id !== project.id).map(p => {
      if (!p.tasks.some(task => task.mirrorTo?.includes(project.id))) return p;
      return {...p,tasks:p.tasks.map(task => task.mirrorTo?.includes(project.id) ?
        {...task,mirrorTo:task.mirrorTo.filter(id => id !== project.id)} : task)};
    });
    if (!saveState({...state, projects, activeProjectId: projects[0]?.id || null})) return;
    quickDrafts.delete(project.id);
    showHome();
    toast(t("Projet supprimé"),true);
  }

  function showModal(focusSelector) {
    modalReturnFocus = document.activeElement;
    modalSnapshot = formSnapshot();
    document.querySelector(".app-shell").inert = true;
    refs.settingsPanel.classList.add("hidden");
    refs.shortcutsPanel.classList.add("hidden");
    refs.modalBackdrop.classList.remove("hidden");
    document.body.style.overflow = "hidden";
    requestAnimationFrame(() => refs.modalForm.querySelector(focusSelector)?.focus());
  }

  function formSnapshot() {
    return JSON.stringify({fields: [...new FormData(refs.modalForm)], checklist: collectChecklist(),
      attachments: attachmentEditor?.items});
  }

  function closeModal(force = false) {
    if (taskSavePending) return false;
    if (force !== true && modalContext && (attachmentEditor?.pending || formSnapshot() !== modalSnapshot) &&
        !confirm(t("Abandonner les modifications non enregistrées ?"))) return false;
    refs.modalBackdrop.classList.add("hidden");
    refs.modalBackdrop.querySelector(".modal")?.classList.remove("prompt-focus-mode");
    document.body.style.overflow = "";
    attachmentEditor?.dispose();
    attachmentEditor = null;
    refs.modalForm.innerHTML = "";
    refs.modalForm.onsubmit = null;
    modalContext = null;
    document.querySelector(".app-shell").inert = false;
    if (modalReturnFocus?.isConnected) modalReturnFocus.focus({preventScroll:true});
    return true;
  }

  async function exportData() {
    if (exportPending || importPending) return;
    if (storageReadError) {
      if (recoveryRaw != null) {
        downloadJson(recoveryRaw, `flow-recovery-${todayISO()}.json`);
        toast(t("Données originales exportées"));
      } else toast(t("Le stockage est inaccessible ; l’export local est indisponible"));
      return;
    }
    const payload = {
      app: "ProjectFlow",
      exportedAt: new Date().toISOString(),
      state,
      prefs
    };
    exportPending = true;
    const button = document.querySelector("#exportBtn");
    button.disabled = true;
    try {
      const items = FlowAttachments.references(payload.state);
      if (items.size) payload.attachmentFiles = await FlowAttachments.exportFiles(items);
      downloadJson(JSON.stringify(payload, null, 2), `projectflow-backup-${todayISO()}.json`);
      toast(t("Sauvegarde exportée"));
    } catch (error) {
      console.error("Flow: export failed", error);
      toast(t("Export impossible. Vérifie que les pièces jointes sont disponibles."));
    } finally {
      exportPending = button.disabled = false;
    }
  }

  function downloadJson(text, filename) {
    const blob = new Blob([text], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function importData(files) {
    if (!files.length || importPending || exportPending) return;
    importPending = true;
    refs.importInput.disabled = true;
    try {
      const markdown = files.every(file=>/\.(md|markdown)$/i.test(file.name));
      const csv = files.length===1 && /\.csv$/i.test(files[0].name);
      if (!markdown && files.length !== 1) { alert(t("Choisis un fichier JSON, un CSV ou plusieurs fichiers Markdown.")); return; }
      const parsed = markdown || csv ? null : JSON.parse((await files[0].text()).replace(/^\uFEFF/, ""));
      if (markdown || csv || (Array.isArray(parsed?.lists) && Array.isArray(parsed?.cards))) {
        const record = csv ? FlowImports.database(await files[0].text(),files[0].name,uid,t) : markdown ? await FlowImports.markdown(files,uid,t) : FlowImports.trello(parsed,uid);
        const [project] = FlowDataModel.normalizeState({projects:[record]},uid).projects;
        const message = csv ? t("Ajouter {count} lignes dans un nouveau projet ? Les colonnes non reconnues deviennent des champs personnalisés.",{count:project.tasks.length}) :
          markdown ? t("Ajouter {count} page(s) Markdown dans un nouveau carnet ?",{count:files.length}) :
          t("Ajouter {count} cartes Trello actives ? Les pièces jointes, commentaires et archives sont exclus.",{count:project.tasks.length});
        if (!confirm(message)) return;
        if (saveState({...state,projects:[...state.projects,project],activeProjectId:project.id})) {
          setActiveProject(project.id);
          toast(t("Données importées"));
        }
        return;
      }
      const incoming = FlowDataModel.normalizeState(parsed?.state ?? parsed, uid);
      const incomingPrefs = parsed?.prefs ? FlowDataModel.normalizePrefs(parsed.prefs) : null;
      const blobs = await FlowAttachments.importFiles(FlowAttachments.references(incoming), parsed?.attachmentFiles);
      if (sync?.enabled) {alert(t("Dissocie cet appareil avant de remplacer ses projets."));return;}
      if (!confirm(t("Remplacer les données actuelles par cette sauvegarde ?"))) return;
      studio.resetHistory();

      const previous = localStorage.getItem(STORAGE_KEY);
      if (previous != null) localStorage.setItem("projectflow.before-import.v1", previous);
      const legacyId = window.__FLOW_LEGACY_MIGRATION__?.id;
      if (legacyId) localStorage.setItem("projectflow.migration.v9", legacyId);
      await FlowAttachments.put(blobs);
      if (!saveState(incoming, true)) return;
      quickDrafts.clear();
      $("ideaText").value = "";
      refs.sidebar.classList.remove("open");
      atHome = false;
      planning = null;
      if (incomingPrefs) savePrefs(incomingPrefs);
      refs.searchInput.value = "";
      refs.priorityFilter.value = "all";
      render();
      toast(t("Données importées"));
    } catch (error) {
      console.error(error);
      alert(error?.name === "QuotaExceededError" ? t("Espace insuffisant pour conserver une copie avant l’import. Exporte les données actuelles et libère de l’espace, puis réessaie.") : t("Impossible d’importer ce fichier. La sauvegarde est invalide ou utilise une version non prise en charge. Les données actuelles sont conservées."));
    } finally {
      refs.importInput && (refs.importInput.value = "");
      refs.importInput.disabled = false;
      importPending = false;
    }
  }

  function toast(message,undo = false) {
    const el = document.createElement("div");
    el.className = "toast";
    el.textContent = message;
    if (undo) {
      el.classList.add("undo-toast");
      const button = document.createElement("button");
      button.textContent = t("Annuler");
      button.onclick = () => stepHistory();
      el.appendChild(button);
    }
    refs.toastContainer.appendChild(el);
    while (refs.toastContainer.children.length > 3) refs.toastContainer.firstElementChild.remove();
    setTimeout(() => {
      el.style.opacity = "0";
      el.style.transform = "translateY(5px)";
      el.style.transition = "150ms ease";
      setTimeout(() => el.remove(), 170);
    }, undo ? 10000 : 2300);
  }

  const THEME_LABELS = {
    classic: "Classique",
    peaceful: "Peaceful",
    cyberpunk: "Cyberpunk"
  };

  function setBaseTheme(baseTheme, silent = false) {
    if (!["classic", "peaceful", "cyberpunk"].includes(baseTheme)) return;
    if (prefs.baseTheme === baseTheme) return;
    if (!savePrefs({...prefs, baseTheme})) return;
    applyTheme();
    if (!silent) toast(t("Mode « {theme} » activé", {theme: t(THEME_LABELS[baseTheme])}));
  }

  function toggleTone() {
    if (!savePrefs({...prefs, tone: prefs.tone === "light" ? "dark" : "light"})) return;
    applyTheme();
    toast(prefs.tone === "dark" ? t("Mode sombre activé") : t("Mode clair activé"));
  }

  function toggleVisualEffects() {
    if (!savePrefs({...prefs, visualEffects: prefs.visualEffects === false})) return;
    applyTheme();
    toast(prefs.visualEffects === false ? t("Effets visuels et animations désactivés") : t("Effets visuels et animations activés"));
  }

  function changeLanguage(choice) {
    if (!["auto", "fr", "en"].includes(choice)) return;
    if (!savePrefs({...prefs, language: choice})) { document.querySelector("#languageSelect").value = prefs.language || "auto"; return; }
    render();
    toast(t("Langue mise à jour"));
  }
  document.querySelector("#languageSelect").addEventListener("change", event => changeLanguage(event.target.value));
  window.addEventListener("languagechange", () => { if (!prefs.language || prefs.language === "auto") render(); });

  // Global events
  const taskDrag = window.FlowTaskDrag.attach(refs.board, refs.nativeDragRegion, moveTask);
  const projectOrder = window.FlowProjectOrder.attach(refs.projectList, moveProject);
  const studio = FlowStudio.attach({t,esc:escapeHtml,statuses:STATUSES,active:getActiveProject,save:saveProject,
    open:openTaskModal,change:moveTask,refresh:render,uid});
  sync = FlowSync.attach({
    t, read:()=>state, uid,
    blocked:()=>Boolean(otherTab || document.querySelector('#ideaText').value || modalContext || taskSavePending || storageReadError || exportPending || importPending || taskDrag.busy || projectOrder.busy || studio.busy),
    apply:projects=>{
      const activeProjectId=projects.some(p=>p.id===state.activeProjectId)?state.activeProjectId:projects[0]?.id||null;
      if(!saveState({...state,activeProjectId,projects},false,"sync"))return false;
      studio.resetHistory();render();return true;
    }
  });
  refs.projectList.addEventListener("click", event => {
    const project = event.target.closest("[data-project-id]");
    if (project) setActiveProject(project.dataset.projectId);
  });
  refs.board.addEventListener("click", event => {
    if (pocket.handleCard(event)) return;
    const toggle = event.target.closest(".card-check");
    if (toggle) return workspace.check(toggle.closest(".task-card").dataset.taskId);
    const add = event.target.closest("[data-add-status]");
    if (add) return openTaskModal(null, add.dataset.addStatus);
    const menu = event.target.closest(".task-menu");
    if (menu) openTaskModal(menu.closest(".task-card").dataset.taskId);
    else if (event.pointerType==="touch" && event.target.closest(".task-card")) openTaskModal(event.target.closest(".task-card").dataset.taskId);
  });
  refs.board.addEventListener("dblclick", event => {
    if (event.target.closest("button")) return;
    const card = event.target.closest(".task-card");
    if (card) openTaskModal(card.dataset.taskId);
  });
  refs.modalForm.addEventListener("input", event => {
    event.target.setCustomValidity?.("");
    if (event.target.id==="taskDueDateField") $("taskStart")?.setCustomValidity("");
  });
  document.querySelector("#exportRecoveryBtn").addEventListener("click", () => {
    if (recoveryRaw != null) downloadJson(recoveryRaw, `flow-recovery-${todayISO()}.json`);
  });
  document.querySelector("#importLabel").addEventListener("keydown", event => {
    if (event.key === "Enter" || event.key === " ") { event.preventDefault(); refs.importInput.click(); }
  });
  document.querySelector("#firstSync").onclick = () => {
    refs.settingsPanel.classList.remove("hidden");
    refs.settingsPanel.querySelector(".sync-settings").open=true;
    refs.settingsPanel.scrollTop=0;
  };
  document.querySelector("#firstImport").onclick=()=>refs.importInput.click();
  function quickAdd(titles) {
    const p = getActiveProject();
    if (!titles.length || !p || importPending) return;
    if (titles.some(title=>title.length>120)) {
      toast(t("Limite chaque ligne à 120 caractères."));
      return;
    }
    const tasks = titles.map(title => ({id:uid("task"),title,description:"",status:"todo",priority:"medium",dueDate:"",createdAt:Date.now(),checklist:[]}));
    if (!saveProject(studio.append(p,tasks))) return;
    $("ideaText").value = "";
    pocket.setSearch(false,false);
    render();
    if (view === "checklist") $("ideaText").focus();
    else {
      $("ideaText").blur();
      refs.board.scrollLeft=0;
      pocket.showCreated(tasks.at(-1).id);
      toast(t("Tâche créée"));
    }
  }
  $("quickIdea").onsubmit = event => {
    event.preventDefault();
    const title = $("ideaText").value.trim();
    if (title) quickAdd([title]);
  };
  $("ideaText").onpaste = event => {
    const text = event.clipboardData?.getData("text");
    if (view !== "checklist" || !text || !/[\n\r]/.test(text)) return;
    event.preventDefault();
    const input = event.target;
    quickAdd(FlowWorkspace.lines(input.value.slice(0,input.selectionStart)+text+input.value.slice(input.selectionEnd)));
  };
  for (const btn of document.querySelectorAll("[data-home]")) btn.onclick = showHome;
  for (const btn of document.querySelectorAll("[data-list]")) btn.onclick = createList;
  for (const btn of document.querySelectorAll("[data-note]")) btn.onclick = () => openPage(null,true);
  $("newProjectBtn").onclick = $("emptyCreateBtn").onclick = () => {
    refs.sidebar.classList.remove("open");
    openProjectModal();
  };
  for (const btn of $("viewTabs").querySelectorAll("[data-view]")) {
    btn.onclick = () => setActiveProject(state.activeProjectId,btn.dataset.view);
  }
  $("newTaskBtn").onclick = () => {
    if (view === "pages") openPage();
    else if (view === "checklist") {
      pocket.setSearch(false);
      $("ideaText").focus();
      $("ideaText").scrollIntoView({block:"center"});
    } else openTaskModal();
  };
  document.querySelector("#closeModalBtn").addEventListener("click", closeModal);
  document.querySelector("#exportBtn").addEventListener("click", exportData);
  document.querySelector("#importInput").addEventListener("change", e => importData([...e.target.files]));
  refs.themeButtons.forEach(button => button.addEventListener("click", () => setBaseTheme(button.dataset.themeChoice)));
  refs.toneSwitch.addEventListener("click", toggleTone);
  refs.visualEffectsSwitch?.addEventListener("click", toggleVisualEffects);
  refs.settingsBtn?.addEventListener("click", event => {
    event.stopPropagation();
    refs.shortcutsPanel.classList.add("hidden");
    refs.settingsPanel?.classList.toggle("hidden");
  });
  refs.closeSettingsBtn?.addEventListener("click", () => refs.settingsPanel?.classList.add("hidden"));

  refs.nativeMinimizeBtn?.addEventListener("click", event => {
    event.stopPropagation();
    nativeCommand("minimize");
  });
  refs.nativeMaximizeBtn?.addEventListener("click", event => {
    event.stopPropagation();
    nativeCommand("maximize");
  });
  refs.nativeCloseBtn?.addEventListener("click", event => {
    event.stopPropagation();
    nativeCommand("close");
  });

  refs.nativeDragRegion?.addEventListener("mousedown", event => {
    if (!isLegacyNativeShell || !refs.html.classList.contains("native-frameless") || event.button !== 0) return;
    if (event.target.closest("button, input, textarea, select, label, a, [role='button'], [role='switch']")) return;
    nativeCommand("drag");
  });
  refs.nativeDragRegion?.addEventListener("dblclick", event => {
    if (!isNativeShell || !refs.html.classList.contains("native-frameless")) return;
    if (event.target.closest(".topbar-actions, button, input, textarea, select, label, a, [role='button'], [role='switch']")) return;
    nativeCommand("maximize");
  });

  document.addEventListener("keydown", event => {
    if (!isNeutralinoShell || event.repeat) return;
    if (event.key === "F11") {
      event.preventDefault();
      nativeCommand("fullscreen");
    } else if (event.key === "Escape" && !modalContext && refs.settingsPanel.classList.contains("hidden") && refs.shortcutsPanel.classList.contains("hidden")) {
      Neutralino.window.isFullScreen().then(fullscreen => {
        if (fullscreen) nativeCommand("fullscreen");
      }).catch(console.warn);
    }
  });

  refs.searchInput.addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      const project = getActiveProject();
      if (project) renderBoard(project);
    }, 100);
  });
  refs.priorityFilter.addEventListener("change", () => {
    const project = getActiveProject();
    if (project) renderBoard(project);
  });

  refs.modalBackdrop.addEventListener("mousedown", e => {
    if (e.target === refs.modalBackdrop) closeModal();
  });

  document.addEventListener("mousedown", event => {
    if (!refs.settingsPanel || refs.settingsPanel.classList.contains("hidden")) return;
    if (refs.settingsPanel.contains(event.target) || refs.settingsBtn?.contains(event.target)) return;
    refs.settingsPanel.classList.add("hidden");
  });

  document.querySelector("#commandBtn").addEventListener("click", () => {
    refs.settingsPanel?.classList.add("hidden");
    refs.shortcutsPanel.classList.toggle("hidden");
  });
  document.querySelector("#closeShortcutsBtn").addEventListener("click", () => refs.shortcutsPanel.classList.add("hidden"));
  document.querySelector("#openSidebarBtn").addEventListener("click", () => refs.sidebar.classList.add("open"));
  document.querySelector("#closeSidebarBtn").addEventListener("click", () => refs.sidebar.classList.remove("open"));

  document.addEventListener("keydown", event => {
    if (event.key === "Tab" && modalContext) {
      const focusable = [...refs.modalBackdrop.querySelectorAll("button, input:not([type='hidden']), select, textarea, [tabindex='0']")].filter(item => !item.disabled && item.getClientRects().length);
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      return;
    }
    if (event.key === "Escape") {
      if (!refs.modalBackdrop.classList.contains("hidden")) closeModal();
      refs.shortcutsPanel.classList.add("hidden");
      refs.settingsPanel?.classList.add("hidden");
      refs.sidebar.classList.remove("open");
      return;
    }

    if (modalContext && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
      event.preventDefault();
      refs.modalForm.requestSubmit();
      return;
    }
    if (event.repeat || modalContext || $("phoneDialog").open || importPending) return;
    if ((event.ctrlKey || event.metaKey) && !event.defaultPrevented && !event.target.isContentEditable &&
        !event.target.closest("input,textarea,select") && ["z","y"].includes(event.key.toLowerCase())) {
      event.preventDefault();
      stepHistory(event.shiftKey || event.key.toLowerCase() === "y");
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      showHome();
      $("globalSearch").focus();
      return;
    }
    if (event.key === "/" && !document.activeElement?.isContentEditable && !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) {
      event.preventDefault();
      if (planning) $("planSearch").focus();
      else if (!getActiveProject()) $("globalSearch").focus();
      else if (pocket.compact) pocket.setSearch(true);
      else refs.searchInput.focus();
      return;
    }

    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "n") {
      event.preventDefault();
      if (event.shiftKey) openProjectModal();
      else openTaskModal();
    }
  });

  document.addEventListener("visibilitychange", () => {
    refs.html.dataset.paused = String(document.hidden || windowPaused);
    applyTheme();
    if (!document.hidden) {
      refreshCalendarDay();
      if (windowPaused && isNeutralinoShell) updateWindowControls().catch(console.warn);
    }
  });
  window.addEventListener("focus", refreshCalendarDay);
  motionPreference.addEventListener("change", applyTheme);

  function refreshCalendarDay() {
    if (todayISO() !== renderedDay) render();
  }

  function scheduleCalendarRefresh() {
    const now = new Date();
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    setTimeout(() => {
      if (!document.hidden) refreshCalendarDay();
      scheduleCalendarRefresh();
    }, midnight - now + 50);
  }

  const productivity = FlowProductivity.attach({t,esc:escapeHtml,statuses:STATUSES});
  const planner = FlowPlanner.attach({t,esc:escapeHtml,all:()=>state.projects,activeId:()=>state.activeProjectId,
    statuses:STATUSES,priority:priorityLabel,today:todayISO,show:showPlanning,batch:editBatch,
    edit:(id,project,date)=>openTaskModal(id,"todo",null,project,date)});
  $("plannerBtn").onclick = () => {
    if (planning) showHome();
    else planner.reset(getActiveProject()?.id);
  };
  const pages = FlowPages.attach({t,esc:escapeHtml,icon,open:openPage,close:closeModal});
  const workspace = FlowWorkspace.attach({t,esc:escapeHtml,icon,all:()=>state.projects,active:getActiveProject,
    save:saveProject,refresh:render,openTask:openTaskModal,showProject:setActiveProject,openPage,dueInfo,stats:projectStats,today:todayISO,statuses:STATUSES});
  const pocket = FlowPocket.attach({t,escapeHtml,priorityLabel,projectStats,dueInfo,cachedPreview,
    statuses:STATUSES,project:getActiveProject,moveTask,openTaskModal,render,check:workspace.check,
    editProject:openProjectModal,deleteProject,fromTemplate,showHome,view:()=>view,tags:renderTags});
  if (!storageReadError && !localStorage.getItem(STORAGE_KEY)) saveState();
  render();
  if (!isNeutralinoShell) window.FlowUpdates?.browserMode();
  if(window.FlowMobile)window.addEventListener("storage",event=>{
    if(event.key!==STORAGE_KEY || event.newValue===event.oldValue)return;
    if(!modalContext && !importPending && !exportPending && !quickDrafts.size && !$("ideaText").value &&
        !document.querySelector("#token").value && !document.querySelector("#phrase").value){
      location.reload();return;
    }
    otherTab=true;
    showStorageError("Un autre onglet a modifié Flow. Recharge la page avant de continuer.");
  });
  const action = launchParams.get("action");
  if (action) history.replaceState(null,"",location.pathname);
  if (window.FlowMobile) navigation = FlowNavigation.attach({
    route, restore:target => {
      if (!target.id && target.view) showPlanning(target.view);
      else if (!target.id || !setActiveProject(target.id,target.view)) showHome();
    },
    closeHomeFilter: workspace.clearFilter,closeModal,closeSearch:()=>pocket.setSearch(false),toggleFocus:togglePromptFocusMode
  });
  sync.start();
  if (action === "install") pocket.installGuide();
  else if (action === "shopping") createList();
  else if (action === "note") openPage(null,true);
  else if (action === "task" || action === "idea") {
    if (!getActiveProject()) openProjectModal();
    else if (action === "task") openTaskModal();
    else {
      if (view !== "checklist") setActiveProject(state.activeProjectId,"columns");
      $("ideaText").focus();
    }
  }
  scheduleCalendarRefresh();
  if (migratedLegacyData) {
    setTimeout(() => toast(t("Données de ta version précédente récupérées")), 350);
  }
})();
