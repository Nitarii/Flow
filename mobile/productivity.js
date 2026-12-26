/* Device-local automations. Only run on explicit task changes, never during imports or sync. */
((root) => {
  "use strict";
  const $ = id => document.getElementById(id);
  const iso = date => date.getUTCFullYear()>9999 ? "" : date.toISOString().slice(0,10);
  const dateAt = day => new Date(day+"T00:00:00Z");
  function offset(day,days) {
    const date = dateAt(day);
    date.setUTCDate(date.getUTCDate()+days);
    return iso(date);
  }
  function advance(day,repeat) {
    if (repeat !== "monthly") return offset(day,repeat === "weekly" ? 7 : 1);
    const date = dateAt(day);
    const last = dateAt(day);
    last.setUTCMonth(last.getUTCMonth()+2,0);
    date.setUTCMonth(date.getUTCMonth()+1,Math.min(date.getUTCDate(),last.getUTCDate()));
    return iso(date);
  }
  function automate(before,project,today,uid,append) {
    if (!before || before.tasks === project.tasks) return project;
    if (!project.rules?.length && !project.tasks.some(t => t.repeat && t.status === "done" && !t.nextOccurrenceId)) return project;
    const prev = new Map(before.tasks.map(task => [task.id,task]));
    const more = [];
    let changed = false;
    const tasks = project.tasks.map(task => {
      if (prev.get(task.id)?.status === task.status) return task;
      let next = task;
      for (const rule of project.rules || []) {
        if (rule.when !== task.status) continue;
        if (next === task) next = {...task};
        if (rule.priority) next.priority = rule.priority;
        if (rule.tag) next.tags = [...new Set([...(next.tags || []),rule.tag])];
        if (Number.isInteger(rule.days)) {
          const due = offset(today,rule.days);
          next.dueDate = next.startDate && next.startDate > due ? next.startDate : due;
        }
        changed = true;
      }
      if (next.status === "done" && next.repeat && !next.nextOccurrenceId) {
        const base = next.dueDate || next.startDate || today;
        const dueDate = advance(base,next.repeat);
        if (!/^\d{4}-/.test(dueDate)) return next;
        const days = Math.round((dateAt(dueDate)-dateAt(base))/86400000);
        const copy = {...next,id:uid("task"),status:"todo",createdAt:Date.now(),dueDate,
          startDate:next.startDate ? offset(next.startDate,days) : "",
          checklist:next.checklist.map(item => ({...item,id:uid("check"),done:false,
            ...(item.dueDate ? {dueDate:offset(item.dueDate,days)} : {})}))};
        delete copy.beforeDone;
        delete copy.point;
        next = {...next,nextOccurrenceId:copy.id};
        more.push(copy);
        changed = true;
      }
      return next;
    });
    if (!changed) return project;
    return more.length ? append({...project,tasks},more) : {...project,tasks};
  }

  function fromTemplate(project,name,uid) {
    const ids = new Map(project.tasks.map(task=>[task.id,uid("task")]));
    const reset = {...project,id:uid("project"),name,createdAt:Date.now(),dueDate:"",
      tasks:project.tasks.map(task=>{
        const item = {...task,id:ids.get(task.id),createdAt:Date.now(),status:"todo",startDate:"",dueDate:"",
          checklist:task.checklist.map(check=>({...check,id:uid("check"),done:false,dueDate:""}))};
        delete item.beforeDone;
        delete item.nextOccurrenceId;
        delete item.mirrorTo;
        return item;
      })};
    delete reset.inbox;
    if (project.pages) reset.pages=project.pages.map(({title,body})=>({id:uid("page"),title,body,createdAt:Date.now()}));
    if (project.links) reset.links=project.links.map(link=>({from:ids.get(link.from),to:ids.get(link.to)}));
    if (project.strokes) reset.strokes=project.strokes.map(line=>({...line,id:uid("line")}));
    return reset;
  }

  function attach({t,esc,statuses}) {
    function mount({id,title,add,rows,html,read}) {
      const field = $(id);
      field.className = "advanced";
      field.innerHTML = `<summary>${title}${rows.length?" · "+rows.length:""}</summary>
        <div class="extra-rows"></div><button class="ghost-button" type="button" data-add>＋ ${add}</button>`;
      const group = field.querySelector(".extra-rows");
      function insert(row) {
        group.insertAdjacentHTML("beforeend",`<div>${html(row)}
          <button type="button" class="plain" data-remove aria-label="${t("Supprimer")}">×</button></div>`);
      }
      rows.forEach(insert);
      field.querySelector("[data-add]").onclick = () => {
        insert({});
        group.lastElementChild.firstElementChild.focus();
      };
      group.onclick = e => { if (e.target.matches("[data-remove]")) e.target.parentNode.remove(); };
      return () => Array.from(group.children,read);
    }
    const input = (key,label,value="",props="")=>`<input name="${key}" aria-label="${label}" placeholder="${label}" value="${esc(value)}" ${props}>`;
    const options = (entries,value)=>entries.map(([key,label])=>`<option value="${key}" ${value===key?"selected":""}>${esc(label)}</option>`).join("");
    function rules(project) {
      const read = mount({
        id:"rules",title:t("Automatisations"),add:t("Ajouter une règle"),rows:project?.rules || [],
        html:rule=>`<select name="when" aria-label="${t("Étape déclenchante")}">
          ${options(statuses.map(stage=>[stage.id,t("Si {stage}",{stage:stage.label})]),rule.when)}</select>
          <select name="priority" aria-label="${t("PRIORITÉ")}">
          ${options([["",t("Priorité inchangée")],["high",t("Haute")],["medium",t("Moyenne")],["low",t("Basse")]],rule.priority)}</select>
          ${input("tag",t("Ajouter une étiquette"),rule.tag)}
          ${input("days",t("Échéance dans (jours)"),rule.days??"",'type="number" min="0" max="3650"')}`,
        read:row=>{
          const [when,priority,tag,days] = row.children;
          return {when:when.value,priority:priority.value,tag:tag.value.trim(),...(days.value ? {days:Number(days.value)} : {})};
        }
      });
      $("rules").querySelector("summary").insertAdjacentHTML("afterend",`<p>${t("À la création ou au changement d’étape, applique les actions renseignées.")}</p>`);
      return ()=>read().filter(rule=>rule.priority||rule.tag||rule.days!=null);
    }
    function fields(project,task) {
      const read = mount({
        id:"customFields",title:t("Champs personnalisés"),add:t("Ajouter un champ"),rows:task?.fields || [],
        html:field=>input("fieldName",t("Nom du champ"),field.name,'list="fieldNames" required')+
          input("fieldValue",t("Valeur"),field.value),
        read:row=>({name:row.children[0].value.trim(),value:row.children[1].value.trim()})
      });
      const names = new Set(project.tasks.flatMap(item=>(item.fields||[]).map(field=>field.name)));
      $("customFields").insertAdjacentHTML("beforeend",`<datalist id="fieldNames">
        ${[...names].map(name=>`<option value="${esc(name)}"></option>`).join("")}</datalist>`);
      return ()=>read().filter(field=>field.name);
    }
    return {rules,fields};
  }
  const api = {attach,automate,advance,fromTemplate};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.FlowProductivity = api;
})(globalThis);
