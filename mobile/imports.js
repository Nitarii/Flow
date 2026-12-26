/* Convert user-provided exports locally. Never follow URLs embedded in an export. */
((root) => {
  "use strict";
  const string = s => typeof s === "string" ? s : "";
  const array = value => Array.isArray(value) ? value : [];
  const fold = value => value.trim().toLowerCase().normalize("NFD").replace(/\p{M}/gu,"");
  function stage(value) {
    const name = fold(value);
    if (/^(done|completed?|fini|fait|terminees?|termines?)$/.test(name)) return "done";
    if (/^(in progress|ongoing|progress|en cours)$/.test(name)) return "progress";
    if (/^(in review|review|validation|en validation)$/.test(name)) return "review";
    if (/^(ready|prets?)$/.test(name)) return "ready";
    if (/^(to ?do|not started|a faire|non commence)$/.test(name)) return "todo";
    return "";
  }
  function trello(board,uid) {
    if (!board || !string(board.name) || !Array.isArray(board.cards) || !Array.isArray(board.lists)) {
      throw new Error("Invalid board");
    }
    const lists = new Map(board.lists.map(list => [list.id,list]));
    const users = new Map(array(board.members).map(m => [m.id,string(m.fullName) || string(m.username)]));
    const definitions = new Map(array(board.customFields).map(field=>[field.id,field]));
    function customField(item) {
      const field = definitions.get(item.idCustomField);
      const option = array(field?.options).find(option=>option.id===item.idValue);
      const raw = option?.value || item.value || {};
      const value = raw.text ?? raw.number ?? raw.date ?? raw.checked;
      return field?.name && value != null ? [{name:string(field.name),value:String(value)}] : [];
    }
    const checks = new Map();
    for (const list of array(board.checklists)) {
      const items = checks.get(list.idCard) || [];
      for (const item of array(list.checkItems)) {
        items.push({id:uid("check"), text:string(item.name),done:item.state==="complete",
          ...(item.due ? {dueDate:string(item.due).slice(0,10)} : {}),
          ...(users.get(item.idMember) ? {owner:users.get(item.idMember)} : {})});
      }
      checks.set(list.idCard,items);
    }
    const tasks = [];
    for (const card of board.cards.filter(c => !c.closed && !lists.get(c.idList)?.closed).sort((a,b)=>a.pos-b.pos)) {
      const list = string(lists.get(card.idList)?.name);
      const status = card.dueComplete ? "done" : stage(list) || "todo";
      const title = string(card.name).trim();
      if (!title) throw new Error("Invalid card");
      const tags = [list,...array(card.labels).map(label=>string(label.name)||string(label.color))].filter(Boolean);
      tasks.push({id:uid("task"),title,description:string(card.desc),priority:"medium",status,tags:[...new Set(tags)],
        fields:array(card.customFieldItems).flatMap(customField),
        owner:array(card.idMembers).map(id => users.get(id)).filter(Boolean).join(", "),
        startDate:string(card.start).slice(0,10),dueDate:string(card.due).slice(0,10),
        createdAt:Date.now(),checklist:checks.get(card.id) || []});
    }
    return {id:uid("project"),name:board.name,description:string(board.desc),color:"#7c8cff",createdAt:Date.now(),tasks};
  }

  async function markdown(files,uid,t) {
    const pages = [];
    for (const file of files) {
      const raw = (await file.text()).replace(/^\uFEFF/,"");
      const heading = /^# ([^\r\n]+)(?:\r?\n){0,2}/.exec(raw);
      const name = file.name.replace(/(?: [0-9a-f]{32})?\.(md|markdown)$/i,"");
      pages.push({id:uid("page"),title:heading?.[1].trim() || name || t("Sans titre"),
        body:raw.slice(heading?.[0].length || 0),createdAt:Date.now()});
    }
    return {id:uid("project"),kind:"notebook",name:t("Pages importées"),description:"",
      color:"#b77cff",createdAt:Date.now(),tasks:[],pages};
  }
  // Notion exports UTF-8 comma-separated databases. Handle quoted newlines
  // and doubled quotes, and reject partial rows before writing anything.
  function parseCSV(raw) {
    const text = raw.replace(/^\uFEFF/,"").replace(/\r\n?/g,"\n");
    const rows = [];
    let cell = "", row = [], quoted = false, ended = false;
    for (let i=0; i<=text.length; i++) {
      const c = text[i] ?? "\n";
      if (quoted) {
        if (c!=='"') cell += c;
        else if (text[i+1]==='"') { cell += '"'; i++; }
        else { quoted = false; ended = true; }
      } else if (c==="," || c==="\n") {
        row.push(cell);
        cell = ""; ended = false;
        if (c==="\n") {
          if (row.some(value=>value.trim())) rows.push(row);
          row = [];
        }
      } else if (ended) throw Error("Invalid CSV");
      else if (c==='"' && !cell) quoted = true;
      else cell += c;
    }
    if (quoted || rows.length < 2 || rows.some(row=>row.length !== rows[0].length)) throw Error("Invalid CSV");
    return rows;
  }
  function database(raw,filename,uid,t) {
    const [names,...rows] = parseCSV(raw);
    const keys = names.map(fold);
    const match = keys.findIndex(key=>["titre","nom","tache","name","title","task"].includes(key));
    const titleIndex = Math.max(0,match);
    const priorities = new Map([["low","low"],["basse","low"],["medium","medium"],["moyenne","medium"],["high","high"],["haute","high"]]);
    const tasks = rows.map(row=>{
      const title = row[titleIndex].trim().replace(/\n/g," ") || t("Sans titre");
      const task = {id:uid("task"),title,createdAt:Date.now(),fields:[],checklist:[]};
      row.forEach((value,i)=>{
        if (i===titleIndex || !value) return;
        const key = keys[i];
        const date = /^\d{4}-\d{2}-\d{2}$/.test(value);
        if (!task.status && /^(etape|statut|status|stage)$/.test(key) && stage(value)) task.status = stage(value);
        else if (!task.priority && /^priorit[ye]$/.test(key) && priorities.has(fold(value))) task.priority = priorities.get(fold(value));
        else if (!task.startDate && /^(start( date)?|debut)$/.test(key) && date) task.startDate = value;
        else if (!task.dueDate && /^(due( date)?|echeance|deadline)$/.test(key) && date) task.dueDate = value;
        else if (!task.owner && /^(owner|assignee|responsable)$/.test(key)) task.owner = value;
        else if (!task.tags && /^(tags|etiquettes)$/.test(key)) task.tags = value.split(",").map(label=>label.trim());
        else if (!task.description && key==="description") task.description = value;
        else task.fields.push({name:names[i].trim() || "#"+(i+1),value});
      });
      return task;
    });
    const name = filename.replace(/(?: [0-9a-f]{32}(?:_all)?)?\.csv$/i,"");
    return {id:uid("project"),name:name || t("Sans titre"),tasks,createdAt:Date.now()};
  }
  const api = {trello,markdown,database};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.FlowImports = api;
})(globalThis);
