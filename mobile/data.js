/* Shared validation for persisted data, migrations and JSON imports. */
((root) => {
  "use strict";
  const attachments = typeof module !== "undefined" && module.exports ? require("./attachments.js") : root.FlowAttachments;
  const object = value => value !== null && typeof value === "object" && !Array.isArray(value);
  const text = (value, fallback = "") => value == null ? fallback : typeof value === "string" ? value : String(value);
  const validDate = value => {
    if (!value) return "";
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error("Date invalide");
    const date = new Date(`${value}T00:00:00Z`);
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new Error("Date invalide");
    return value;
  };
  function normalizeState(input, makeId) {
    if (!object(input) || !Array.isArray(input.projects)) throw new Error("Liste de projets invalide");
    if (input.version != null && input.version !== 1) throw new Error("Version de sauvegarde non prise en charge");
    const projectIds = new Set();
    const id = (record, ids, prefix) => {
      const value = typeof record.id === "string" && record.id ? record.id : makeId(prefix);
      if (ids.has(value)) throw new Error("Identifiants dupliqués dans la sauvegarde");
      ids.add(value);
      return value;
    };
    const list = (value, name) => {
      if (value == null) return [];
      if (!Array.isArray(value)) throw new Error(`${name} invalide`);
      return value;
    };
    const created = value => typeof value === "number" && Number.isFinite(value) ? value : Date.now();
    const projects = input.projects.map(project => {
      if (!object(project)) throw new Error("Projet invalide");
      const taskIds = new Set();
      const pageIds = new Set();
      const normalized = {
        ...project,
        id: id(project, projectIds, "project"),
        name: text(project.name, "Projet sans nom"),
        ...(project.rules == null ? {} : {rules:list(project.rules,"Automatisations").map(rule => {
          if (!object(rule) || !["todo","ready","progress","review","done"].includes(rule.when) ||
              rule.days != null && (!Number.isInteger(rule.days) || rule.days < 0 || rule.days > 3650) ||
              rule.priority && !["low","medium","high"].includes(rule.priority)) throw Error("Invalid rule");
          return {...rule,tag:text(rule.tag)};
        })}),
        ...(project.pages == null ? {} : {
          pages: list(project.pages, "Pages").map(page => {
            if (!object(page) || typeof page.title !== "string" || typeof page.body !== "string") {
              throw new Error("Page invalide");
            }
            const record = {...page, id: id(page, pageIds, "page"), createdAt: created(page.createdAt)};
            if (page.revisions != null) record.revisions = list(page.revisions,"Historique").map(version => {
              if (!object(version) || typeof version.body !== "string" || typeof version.title !== "string") {
                throw Error("Invalid revision");
              }
              return {title:version.title,body:version.body,savedAt:created(version.savedAt)};
            });
            return record;
          })
        }),
        description: text(project.description),
        color: /^#[0-9a-f]{6}$/i.test(project.color || "") ? project.color : "#7c8cff",
        dueDate: validDate(project.dueDate),
        createdAt: created(project.createdAt),
        tasks: list(project.tasks, "Liste des tâches").map(task => {
          if (!object(task)) throw new Error("Tâche invalide");
          const checklistIds = new Set();
          return {
            ...task,
            ...(task.attachments == null ? {} : {attachments: attachments.normalize(task.attachments)}),
            id: id(task, taskIds, "task"),
            title: text(task.title, "Tâche sans titre"),
            ...(task.owner == null ? {} : {owner:text(task.owner)}),
            ...(task.startDate == null ? {} : {startDate:validDate(task.startDate)}),
            ...(task.repeat == null ? {} : {repeat:["daily","weekly","monthly"].includes(task.repeat) ? task.repeat : ""}),
            ...(task.fields == null ? {} : {fields:list(task.fields,"Champs").map(field => {
              if (!object(field)) throw Error("Invalid field");
              return {name:text(field.name),value:text(field.value)};
            })}),
            ...(task.mirrorTo == null ? {} : {mirrorTo:[...new Set(list(task.mirrorTo,"Cartes en miroir").filter(id => typeof id === "string"))]}),
            ...(task.tags == null ? {} : {tags: [...new Set(list(task.tags, "Étiquettes").map(tag => text(tag).trim()).filter(Boolean))]}),
            ...(task.beforeDone == null ? {} : {beforeDone: {
              status: ["todo", "ready", "progress", "review"].includes(task.beforeDone.status) ? task.beforeDone.status : "todo",
              unchecked: list(task.beforeDone.unchecked, "Sous-étapes").filter(id => typeof id === "string")
            }}),
            description: text(task.description),
            status: ["todo", "ready", "progress", "review", "done"].includes(task.status) ? task.status : "todo",
            priority: ["high", "medium", "low"].includes(task.priority) ? task.priority : "medium",
            dueDate: validDate(task.dueDate),
            createdAt: created(task.createdAt),
            checklist: list(task.checklist, "Checklist").map(item => {
              if (!object(item)) throw new Error("Sous-étape invalide");
              return {...item,
                ...(item.dueDate == null ? {} : {dueDate:validDate(item.dueDate)}),
                ...(item.owner == null ? {} : {owner:text(item.owner)}),
                id: id(item, checklistIds, "check"), text: text(item.text), done: item.done === true};
            })
          };
        })
      };
      const coord = n => Number.isFinite(n) && Math.abs(n) <= 1000000;
      for (const task of normalized.tasks) {
        if (task.point != null && (!object(task.point) || !coord(task.point.x) || !coord(task.point.y))) throw Error("Invalid position");
      }
      if (project.links != null) {
        const ids = new Set();
        normalized.links = list(project.links, "Links").filter(link => {
          if (!object(link) || !taskIds.has(link.from) || !taskIds.has(link.to) || link.from === link.to) return false;
          const key = JSON.stringify([link.from,link.to]);
          if (ids.has(key)) return false;
          ids.add(key);
          return true;
        }).map(({from,to}) => ({from,to}));
      }
      if (project.strokes != null) {
        const ids = new Set();
        normalized.strokes = list(project.strokes,"Drawing").map(line => {
          if (!object(line) || !Array.isArray(line.xy) || line.xy.length < 4 || line.xy.length % 2 ||
              !line.xy.every(coord) || typeof line.color!=="string" || !/^#[0-9a-f]{6}$/i.test(line.color)) throw Error("Invalid drawing");
          return {id:id(line,ids,"line"), color:line.color, xy:line.xy};
        });
      }
      return normalized;
    });
    return {...input, version: 1, projects,
      activeProjectId: projects.some(project => project.id === input.activeProjectId) ? input.activeProjectId : projects[0]?.id || null};
  }
  function normalizePrefs(raw) {
    if (!object(raw)) raw = {};
    let baseTheme = ["classic", "peaceful", "cyberpunk"].includes(raw.baseTheme) ? raw.baseTheme : null;
    let tone = raw.tone === "light" ? "light" : "dark";
    if (!baseTheme) {
      const legacy = String(raw.theme || "");
      if (legacy.startsWith("peaceful")) { baseTheme = "peaceful"; tone = legacy.endsWith("dark") ? "dark" : "light"; }
      else if (legacy.startsWith("cyberpunk")) { baseTheme = "cyberpunk"; tone = legacy.endsWith("light") ? "light" : "dark"; }
      else { baseTheme = raw.ui === "cyberpunk" ? "cyberpunk" : "classic"; tone = legacy === "classic-light" || raw.classicTheme === "light" ? "light" : "dark"; }
    }
    return {baseTheme, tone, visualEffects: raw.visualEffects !== false,
      language: ["auto", "fr", "en"].includes(raw.language) ? raw.language : "auto"};
  }
  const api = Object.freeze({normalizeState, normalizePrefs});
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.FlowDataModel = api;
})(typeof window === "undefined" ? globalThis : window);
