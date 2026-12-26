/* Project lists and the cross-project home screen. All views share the same tasks. */
((root) => {
  "use strict";
  const $ = id => document.getElementById(id);
  const fold = value => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const index = new WeakMap();
  function matches(record, query) {
    if (!query) return true;
    if (!index.has(record)) {
      index.set(record, fold([record.name, record.title, record.description, record.body, record.owner,
        ...(record.fields || []).flatMap(field => [field.name,field.value]),
        ...(record.tags || []), ...(record.checklist || []).flatMap(item => [item.text,item.owner])].join(" ")));
    }
    return index.get(record).includes(query);
  }

  function withStatus(task, status) {
    if (task.status === status) return task;
    const next = {...task, status};
    // Completing a card should be reversible, including partially finished subtasks.
    if (status === "done") {
      next.beforeDone = {
        status: task.status,
        unchecked: task.checklist.filter(item => !item.done).map(item => item.id)
      };
      next.checklist = task.checklist.map(item => item.done ? item : {...item, done:true});
    } else if (task.beforeDone) {
      const restore = new Set(task.beforeDone.unchecked);
      next.checklist = task.checklist.map(item => restore.has(item.id) ? {...item, done:false} : item);
      delete next.beforeDone;
    }
    return next;
  }
  function toggle(task) {
    return withStatus(task, task.status === "done" ? task.beforeDone?.status || "todo" : "done");
  }
  function lines(text) {
    return text.split(/\r\n?|\n/).map(line => line.trim().replace(/^([-*•] |\d+[.)] )\s*(\[[ xX]\] )?/, "").trim()).filter(Boolean);
  }
  function attach({t, esc, icon, all, active, save, refresh, openTask, showProject, openPage, dueInfo, stats, today, statuses}) {
    let hideDone = false, previousId, language, scope = "all", timer;
    const rows = new Map();
    function check(id,p = active()) {
      if (!p) return;
      const task = p.tasks.find(item => item.id === id);
      if (!task || !save({...p,tasks:p.tasks.map(item => item === task ? toggle(task) : item)})) return;
      refresh();
    }
    // A mirror is a reference. Only the original task is stored, counted or automated.
    const mirrorCache = new WeakMap();
    function mirrorField(source,task) {
      if (all().length < 2) return "";
      const selected = new Set(task?.mirrorTo);
      return `<details id="mirrorField" class="advanced">
        <summary>${t("Afficher aussi dans")}${selected.size ? " · "+selected.size : ""}</summary>
        <p>${t("Les modifications et la suppression de cette carte s’appliquent à tous ses miroirs.")}</p>
        <div>${all().filter(p => p !== source).map(p=>`<label>
          <input type="checkbox" name="mirrorTo" value="${esc(p.id)}" ${selected.has(p.id)?"checked":""}>
          ${esc(p.name)}</label>`).join("")}</div></details>`;
    }
    function mirrors(target,query,priority) {
      const area = $("mirrors"), list = area.querySelector("div");
      const links = [];
      if (target) for (const p of all()) {
        if (p === target) continue;
        if (!mirrorCache.has(p)) mirrorCache.set(p,p.tasks.filter(task=>task.mirrorTo?.length));
        for (const task of mirrorCache.get(p)) {
          if (task.mirrorTo.includes(target.id) && (priority === "all" || priority === task.priority) && matches(task,query)) {
            links.push({p,task});
          }
        }
      }
      area.hidden = !links.length;
      list.innerHTML = links.map(({p,task},i) => `<div class="list-item" data-mirror="${i}">
        <button type="button" role="checkbox" aria-checked="${task.status==="done"}" aria-label="${esc(task.title)}">
          <i>${icon("check")}</i><span>${esc(task.title)}<small>${esc(p.name)} · ${statuses.find(s=>s.id===task.status).label}</small></span>
        </button>
        <button data-edit aria-label="${esc(t("Modifier {title}",{title:task.title}))}">${icon("more")}</button>
      </div>`).join("");
      list.onclick = e => {
        const row = e.target.closest("[data-mirror]");
        if (!row) return;
        const {p,task} = links[row.dataset.mirror];
        if (e.target.closest("[data-edit]")) openTask(task.id,"todo",null,p);
        else check(task.id,p);
      };
    }
    $("items").onclick = event => {
      const row = event.target.closest("[data-item]");
      if (!row) return;
      if (event.target.closest("[data-edit]")) return openTask(row.dataset.item);
      const next = row.nextElementSibling || row.previousElementSibling;
      check(row.dataset.item);
      if (!row.isConnected) (next?.querySelector("button") || $("ideaText")).focus({preventScroll:true});
    };
    $("toggleDone").onclick = () => {
      hideDone = !hideDone;
      refresh();
    };
    $("resetDone").onclick = () => {
      const p = active();
      if (!p || !confirm(t("Décocher tous les éléments terminés de cette liste ?"))) return;
      if (save({...p, tasks:p.tasks.map(task => task.status === "done" ? toggle(task) : task)})) {
        hideDone = false;
        refresh();
      }
    };
    function checklist(p, tasks) {
      const container = $("items");
      if (p?.id !== previousId || language !== document.documentElement.lang) {
        rows.clear();
        container.replaceChildren();
        language = document.documentElement.lang;
        previousId = p?.id;
        hideDone = false;
      }
      if (!p) return;
      const {total,done} = stats(p);
      const left = total - done;
      $("leftCount").textContent = total && !left ? t("Tout est coché") :
        t(left === 1 ? "{count} restant" : "{count} restants", {count:left});
      $("toggleDone").textContent = hideDone ? t("Tout afficher") : t("À faire seulement");
      $("toggleDone").setAttribute("aria-pressed", hideDone);
      $("toggleDone").hidden = !done && !hideDone;
      $("resetDone").hidden = !done;
      // Preserve list order and the focused row even when hundreds of items are checked.
      const seen = new Set();
      let cursor = container.firstElementChild;
      for (const task of tasks) {
        const checked = task.status === "done";
        if (checked && hideDone) continue;
        seen.add(task.id);
        let row = rows.get(task.id);
        if (!row) {
          row = document.createElement("div");
          row.className = "list-item";
          row.dataset.item = task.id;
          row.innerHTML = `<button type="button" role="checkbox"><i>${icon("check")}</i><span></span></button>
            <button type="button" data-edit>${icon("more")}</button>`;
          rows.set(task.id,row);
        }
        if (task !== row.task) {
          row.task = task;
          row.firstElementChild.setAttribute("aria-checked",checked);
          row.querySelector("span").textContent = task.title;
          row.lastElementChild.setAttribute("aria-label",t("Modifier {title}",{title:task.title}));
        }
        if (cursor === row) cursor = cursor.nextElementSibling;
        else container.insertBefore(row,cursor);
      }
      for (const [id,row] of rows) if (!seen.has(id)) { row.remove(); rows.delete(id); }
      $("listHint").hidden = !!seen.size;
      $("listHint").textContent = !total ? t("Ajoute un élément ou colle plusieurs lignes à la fois.") :
        !tasks.length ? t("Aucune tâche ne correspond aux filtres.") : t("Tout est coché");
    }

    function home() {
      clearTimeout(timer);
      const projects = all();
      $("emptyState").querySelector("h1").textContent = projects.length ? t("Mon espace") : t("Bienvenue dans Flow");
      $("library").hidden = !projects.length;
      $("globalSearch").value = projects.length ? $("globalSearch").value : "";
      if (!projects.length) scope = "all";
      updateFilter();
      const query = fold($("globalSearch").value.trim());
      const results = [];
      const date = today();
      function include(p, record, type, label, title) {
        if (scope !== "all" && (!record.dueDate || (scope === "today" && record.dueDate !== date) ||
            record.status === "done" || (type === "project" && p.tasks.length && stats(p).done === p.tasks.length))) return;
        if (matches(record,query)) results.push({p,record,type,label,title});
      }
      for (const p of projects) {
        const {total,done} = stats(p);
        include(p,p,"project",p.kind === "notebook" ? t(p.pages?.length === 1 ? "{count} page" : "{count} pages",{count:p.pages?.length || 0}) :
          t("{done} sur {total}",{done,total}),p.name);
        if (!query && scope === "all") continue;
        for (const task of p.tasks) include(p, task, "task", p.name, task.title);
        if (scope === "all") for (const page of p.pages || []) include(p, page, "page", p.name, page.title);
      }
      if (scope !== "all") results.sort((a,b) => a.record.dueDate.localeCompare(b.record.dueDate));
      const target = $("results");
      target.replaceChildren();
      if (!results.length) {
        target.innerHTML = `<p class="blank-hint">${t(query ? "Aucun résultat" : "Aucune échéance")}</p>`;
        return;
      }
      let start = 0;
      function more() {
        const slice = results.slice(start,start+50);
        target.insertAdjacentHTML("beforeend",slice.map(({p,record,type,label,title},i) => {
          const key = type === "project" ? (p.kind === "shopping" ? "basket" : p.kind === "notebook" ? "page" : "folder")
            : type === "task" ? "tickbox" : "page";
          const due = dueInfo(record.dueDate);
          return `<button data-index="${start+i}" style="--project:${p.color}">
            ${icon(key)}<span><strong>${esc(title)}</strong><small>${esc(label)}</small></span>
            ${due.days !== null ? `<small class="${due.overdue && record.status !== "done" ? "late" : ""}">${due.label}</small>` : ""}
            ${icon("right")}</button>`;
        }).join(""));
        start += slice.length;
        if (start < results.length) target.insertAdjacentHTML("beforeend",`<button data-more>${t("Afficher la suite")}</button>`);
      }
      more();
      target.onclick = event => {
        const button = event.target.closest("button");
        if (!button) return;
        if (button.hasAttribute("data-more")) { button.remove(); more(); return; }
        const {p,record,type} = results[button.dataset.index];
        if (!showProject(p.id, type === "page" ? "pages" : type === "task" && p.kind !== "shopping" ? "columns" : undefined)) return;
        if (type === "task") openTask(record.id);
        if (type === "page") openPage(record.id);
      };
    }
    function updateFilter() {
      $("library").classList.toggle("filtered",scope !== "all" || !!$("globalSearch").value);
      for (const tab of document.querySelectorAll("[data-scope]")) tab.setAttribute("aria-pressed",tab.dataset.scope === scope);
    }
    function clearFilter() {
      $("globalSearch").value = "";
      $("globalSearch").blur();
      scope = "all";
      home();
    }
    $("globalSearch").oninput = () => {
      updateFilter();
      clearTimeout(timer);
      timer = setTimeout(home,100);
    };
    for (const button of document.querySelectorAll("[data-scope]")) button.onclick = () => {
      scope = button.dataset.scope;
      home();
    };
    return {check,checklist,home,clearFilter,mirrors,mirrorField};
  }
  const api = {attach,fold,matches,withStatus,toggle,lines};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.FlowWorkspace = api;
})(globalThis);
