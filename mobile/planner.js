/* The four planning views operate on the same filtered set of project tasks. */
((root) => {
  "use strict";
  const $ = id => document.getElementById(id);
  const iso = d => d.toISOString().slice(0,10);
  const utc = day => new Date(day+"T00:00:00Z");
  const values = (n,fn) => Array.from({length:n},(_,i)=>fn(i)).join("");
  function csv(rows) {
    // Neutralize spreadsheet formulas, including those preceded by whitespace.
    return "\uFEFF"+rows.map(row=>row.map(cell=>{
      const text = String(cell ?? "");
      const safe = /^\s*[=+\-@]/.test(text) ? "'"+text : text;
      return '"'+safe.replaceAll('"','""')+'"';
    }).join(",")).join("\r\n");
  }
  function monthRange(day) {
    const first = day.slice(0,7)+"-01";
    const end = utc(first);
    end.setUTCMonth(end.getUTCMonth()+1,0);
    return {first,last:iso(end),days:end.getUTCDate(),padding:(utc(first).getUTCDay()+6)%7};
  }
  function range(task) {
    const end = task.dueDate || task.startDate;
    return {start:task.startDate && task.startDate < end ? task.startDate : end,end};
  }
  // Only total columns with an unambiguous numeric format and a consistent unit.
  function summarize(cells) {
    let count = 0, sum = 0, unit;
    for (const cell of cells) {
      if (!cell?.trim()) continue;
      const parts = /^(-?\d+(?:[.,]\d+)?)\s*([€£$]?)$/.exec(cell.trim());
      if (!parts || (unit !== undefined && parts[2] !== unit)) return null;
      unit = parts[2];
      sum += Number(parts[1].replace(",","."));
      count++;
    }
    return count && Number.isFinite(sum) ? {sum,average:sum/count,unit} : null;
  }
  function attach({t,esc,all,activeId,statuses,priority,today,show,edit,batch}) {
    const result = $("planResults");
    const project = $("planProject"), status = $("planStatus"), search = $("planSearch");
    const owner = $("planOwner"), tag = $("planTag"), rank = $("planPriority");
    const storage = "flow.planning.views.v1";
    let sortField;
    let mode, day = today(), sort = 5, sign = 1, rows = [], columns = [], limit = 100, debounce;
    const label = id => statuses.find(s=>s.id===id).label;
    const lang = () => document.documentElement.lang;
    const late = task => task.status !== "done" && task.dueDate && task.dueDate < today();
    const blank = () => `<p class="blank-hint">${t("Aucun résultat")}</p>`;
    const format = (day,opts) => utc(day).toLocaleDateString(lang(),{...opts,timeZone:"UTC"});
    function readViews() {
      try {
        const views = JSON.parse(localStorage.getItem(storage));
        if (Array.isArray(views)) return views.filter(v => v && typeof v.name==="string" &&
          ["table","calendar","timeline","dashboard"].includes(v.mode));
      } catch {}
      return [];
    }
    function writeViews(views) {
      try { localStorage.setItem(storage,JSON.stringify(views)); }
      catch { alert(t("Impossible d’enregistrer cette vue sur cet appareil.")); }
      renderViews();
    }
    function renderViews() {
      const views = readViews();
      const saved = $("savedViews");
      saved.innerHTML = views.map((v,i)=>`<div>
        <button data-load="${i}" ${v.project && !all().some(p=>p.id===v.project) ? "disabled" : ""}>${esc(v.name)}</button>
        <button data-remove="${i}" aria-label="${esc(t("Supprimer la vue {name}",{name:v.name}))}">×</button></div>`).join("");
      saved.onclick = event => {
        const {load,remove} = event.target.dataset;
        if (remove != null && confirm(t("Supprimer la vue « {name} » ?",{name:views[remove].name}))) {
          writeViews(views.filter((_,i)=>i!==Number(remove)));
        }
        if (load == null) return;
        const v = views[load];
        search.value = v.query || "";
        status.value = v.status;
        owner.value = v.owner;
        rank.value = v.rank;
        tag.value = v.tag;
        sort = Number.isInteger(v.sort) && v.sort>=0 ? v.sort : 5;
        sortField = v.sortField;
        sign = v.sign === -1 ? -1 : 1;
        limit = 100;
        $("planOptions").open = false;
        show(v.mode,v.project);
      };
    }
    $("saveView").onclick = () => {
      const name = prompt(t("Nom de la vue sur cet appareil"))?.trim();
      if (!name) return;
      const entry = {name,mode,project:project.value,query:search.value,status:status.value,
        owner:owner.value,rank:rank.value,tag:tag.value,sort,sortField,sign};
      writeViews([entry,...readViews().filter(v=>v.name!==name)]);
    };
    $("resetView").onclick = () => {
      clearFilters();
      draw();
    };
    function selectOptions(node,choices) {
      const previous = node.value;
      node.replaceChildren(...choices.map(([value,name])=>new Option(name,value)));
      if (choices.some(([key])=>key===previous)) node.value = previous;
    }
    function render(next,initial) {
      mode = next;
      const selection = initial ?? project.value;
      project.innerHTML = `<option value="">${t("Tous les projets")}</option>`+
        all().map(p=>`<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("");
      if (all().some(p=>p.id===selection)) project.value = selection;
      const previous = status.value;
      status.innerHTML = [["",t("Toutes les étapes")],["open",t("À faire seulement")],["late",t("En retard")],
        ...statuses.map(s=>[s.id,s.label])].map(([id,title])=>`<option value="${id}">${title}</option>`).join("");
      status.value = previous;
      const owners = new Set(), tags = new Set();
      for (const p of all()) for (const task of p.tasks) {
        if (task.owner) owners.add(task.owner);
        for (const tag of task.tags || []) tags.add(tag);
      }
      selectOptions(owner,[["",t("Tous les responsables")],["@",t("Non attribué")],
        ...[...owners].sort().map(name=>["@"+name,name])]);
      selectOptions(tag,[["",t("Toutes les étiquettes")],...[...tags].sort().map(name=>[name,name])]);
      selectOptions(rank,[["",t("Toutes priorités")],...["high","medium","low"].map(key=>[key,priority(key)])]);
      renderViews();
      if ($("batchValue").lang!==lang()) {
        $("batchValue").lang=lang();
        batchInput();
      }
      for (const tab of document.querySelectorAll("[data-plan]")) tab.setAttribute("aria-pressed",tab.dataset.plan===mode);
      draw();
    }
    function draw() {
      clearTimeout(debounce);
      const query = FlowWorkspace.fold(search.value.trim());
      const count = [rank,tag,owner].filter(node=>node.value).length;
      $("filterCount").textContent = count ? " · "+count : "";
      rows = [];
      const names = new Set();
      for (const p of all()) {
        if (project.value && project.value !== p.id) continue;
        for (const task of p.tasks) {
          if (status.value === "late" ? !late(task) : status.value === "open" ?
            task.status === "done" : status.value && task.status !== status.value) continue;
          if (owner.value && "@"+(task.owner || "") !== owner.value ||
              rank.value && task.priority !== rank.value || tag.value && !task.tags?.includes(tag.value)) continue;
          if (!FlowWorkspace.matches(task,query)) continue;
          const fields = new Map();
          for (const field of task.fields || []) {
            names.add(field.name);
            fields.set(field.name,[fields.get(field.name),field.value].filter(Boolean).join(" · "));
          }
          rows.push({task,p,fields});
        }
      }
      columns = [
        [t("Tâche"),row=>row.task.title], [t("Projet"),row=>row.p.name],
        [t("ÉTAPE"),row=>label(row.task.status)], [t("PRIORITÉ"),row=>priority(row.task.priority)],
        [t("Début"),row=>row.task.startDate], [t("Échéance"),row=>row.task.dueDate],
        [t("Responsable"),row=>row.task.owner], [t("Étiquettes"),row=>row.task.tags?.join(", ")],
        ...[...names].map(name=>[name,row=>row.fields.get(name)])
      ];
      if (sortField) sort = columns.findIndex(([name],i)=>i>=8 && name===sortField);
      if (sort < 0 || sort >= columns.length) {sort=5;sortField=undefined;}
      const value = columns[sort][1];
      const compare = new Intl.Collator(lang(),{numeric:true,sensitivity:"base"}).compare;
      rows.sort((a,b)=>{
        const x = value(a) || "", y = value(b) || "";
        if (!x || !y) return Number(!x)-Number(!y);
        return sign*compare(x,y);
      });
      $("csv").disabled = !rows.length;
      $("batchEdit").hidden = !rows.length || mode !== "table";
      $("batchCount").textContent = t("Modifier les résultats ({count})",{count:rows.length});
      const renderers = {table,calendar,timeline,dashboard};
      result.innerHTML = renderers[mode]();
    }
    function table() {
      if (!rows.length) return blank();
      return `<div class="data-scroll" tabindex="0"><table><thead><tr>
        ${columns.map(([name],i)=>`<th scope="col" aria-sort="${i!==sort?"none":sign===1?"ascending":"descending"}">
          <button data-sort="${i}">${esc(name)} ${i===sort?sign===1?"↑":"↓":""}</button></th>`).join("")}</tr></thead>
        <tbody>${rows.slice(0,limit).map((row,i)=>`<tr data-row="${i}" style="--project:${row.p.color}">
          ${columns.map(([,pick],col)=>`<td class="${col===5 && late(row.task)?"late":""}">${col===0?
            `<button>${esc(row.task.title)}</button>`:esc(pick(row)||"—")}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
        ${rows.length>limit?`<button class="ghost-button" data-more>${t("Afficher la suite")}</button>`:""}`;
    }
    function month() {
      return `<div class="month-nav"><strong>${format(day,{month:"long",year:"numeric"})}</strong>
        <button data-shift="-1" aria-label="${t("Mois précédent")}">‹</button>
        <button data-shift="0">${t("Aujourd’hui")}</button>
        <button data-shift="1" aria-label="${t("Mois suivant")}">›</button></div>`;
    }
    function calendar() {
      const {first,days,padding} = monthRange(day);
      const dates = new Map();
      function add(date,row,title,owner,done) {
        if (!date) return;
        if (!dates.has(date)) dates.set(date,[]);
        dates.get(date).push({row,title,owner,done});
      }
      rows.forEach(({task},i)=>{
        add(task.dueDate||task.startDate,i,task.title,task.owner,task.status==="done");
        if (task.dueDate && task.startDate !== task.dueDate) add(task.startDate,i,t("Début")+" · "+task.title,task.owner,task.status==="done");
        for (const check of task.checklist) add(check.dueDate,i,check.text+" · "+task.title,check.owner,check.done);
      });
      const entries = dates.get(day) || [];
      return month()+`<div class="month-grid">
        ${values(7,i=>`<div>${format("2024-01-0"+(i+1),{weekday:"short"})}</div>`)}
        ${values(padding,()=>"<span></span>")}
        ${values(days,i=>{
          const date = first.slice(0,8)+String(i+1).padStart(2,"0");
          const list = dates.get(date) || [];
          return `<button data-day="${date}" aria-pressed="${day===date}" class="${date===today()?"today":""}">
            <span>${i+1}</span>${list.length?`<small>${list.length}</small><strong>${esc(list[0].title)}</strong>`:""}</button>`;
        })}</div>
        <div class="plan-line"><h2>${format(day,{weekday:"long",day:"numeric",month:"long"})}</h2>
          <button class="ghost-button" data-create>＋ ${t("Ajouter")}</button></div>
        ${entries.length ? entries.map(({row,title,owner,done})=>`<button class="day-task" data-row="${row}" style="--project:${rows[row].p.color}">
          <strong>${done?"✓ ":""}${esc(title)}</strong>
          <small>${esc([rows[row].p.name,owner].filter(Boolean).join(" · "))}</small></button>`).join("") : blank()}`;
    }
    function timeline() {
      const {first,last,days} = monthRange(day);
      const lines = rows.map(({task,p},i)=>{
        const {start,end} = range(task);
        if (!end || start>last || end<first) return "";
        const left = start<first ? 1 : Number(start.slice(-2));
        const right = end>last ? days : Number(end.slice(-2));
        return `<button data-row="${i}" class="period" style="--project:${p.color}">
          <strong>${esc(task.title)}<small>${esc(p.name)} · ${start} – ${end}</small></strong>
          <span style="grid-column:${left+1}/${right+2}"></span></button>`;
      }).join("");
      return month()+(lines ? `<div class="data-scroll" tabindex="0"><div class="timeline" style="--days:${days}">
        <div class="period"><strong>${t("Tâches")}</strong>${values(days,i=>`<small>${i+1}</small>`)}</div>
        ${lines}</div></div>` : blank());
    }
    function dashboard() {
      if (!rows.length) return blank();
      const colors = ["#9a91ff","#60dcbf","#f0b066","#ed829a","#66b3ff"];
      const count = key => rows.reduce((acc,row)=>acc+Number(!!key(row.task)),0);
      const done = count(task=>task.status==="done"), total = rows.length;
      const progress = Math.round(done/total*100);
      const formatter = new Intl.NumberFormat(lang(),{maximumFractionDigits:2});
      const numbers = columns.slice(8).map(([field,pick])=>{
        const summary = summarize(rows.map(pick));
        if (!summary) return "";
        const amount = value => formatter.format(value)+" "+summary.unit;
        return `<article class="totals"><h2>${esc(field)}</h2>
          <div>${t("Somme")}<strong>${amount(summary.sum)}</strong></div>
          <div>${t("Moyenne des valeurs")}<strong>${amount(summary.average)}</strong></div></article>`;
      }).join("");
      function bars(name,values,filter="stage-filter") {
        return `<article><h2>${name}</h2>${values.map(([text,n,color,key],i)=>
          `<button class="bar" ${key?`data-${filter}="${esc(key)}"`:"disabled"}>
            <span>${esc(text)}</span><i style="--size:${n*100/total}%;--color:${color||colors[i%5]}"></i>${n}</button>`).join("")}</article>`;
      }
      function group(by,title) {
        const counts = new Map();
        for (const row of rows) {
          const key = by(row);
          counts.set(key,1+(counts.get(key)||0));
        }
        return [...counts].sort((a,b)=>b[1]-a[1]).map(([key,n])=>[title(key),n,null,key]);
      }
      return `<div class="charts">
        <article class="ring"><div style="--done:${progress}%"><strong>${progress}%</strong></div>
          <h2>${t("{done} sur {total}",{done,total})}</h2>
          <button class="ghost-button" data-stage-filter="late">${t("En retard")} · ${count(late)}</button></article>
        ${bars(t("Étapes"),statuses.map(s=>[s.label,count(task=>task.status===s.id),s.color,s.id]))}
        ${bars(t("Priorités"),["high","medium","low"].map(key=>[priority(key),count(task=>task.priority===key),null,key]),"rank-filter")}
        ${bars(t("Responsables"),group(row=>"@"+(row.task.owner||""),key=>key.slice(1)||t("Non attribué")),"owner-filter")}
        ${bars(t("Projets"),group(row=>row.p.id,key=>all().find(p=>p.id===key).name),"project-filter")}
        ${numbers}</div>`;
    }
    function batchInput() {
      const field = $("batchAction").value;
      const options = field==="status" ? statuses.map(s=>[s.id,s.label]) :
        field==="priority" ? ["high","medium","low"].map(key=>[key,priority(key)]) : null;
      const input = document.createElement(options?"select":"input");
      if (options) selectOptions(input,options);
      else {
        input.type = field==="dueDate"?"date":"text";
        input.required = true;
        if (input.type==="date") input.max="9999-12-31";
      }
      input.className = "select-control";
      input.setAttribute("aria-label",t("Valeur"));
      $("batchValue").replaceChildren(input);
    }
    $("batchAction").onchange = batchInput;
    $("batchEdit").querySelector("form").onsubmit = event => {
      event.preventDefault();
      draw();
      const value = $("batchValue").firstElementChild.value.trim();
      if (!value || !rows.length || !confirm(t("Appliquer à toutes les tâches filtrées ({count}), y compris les lignes hors écran ?",{count:rows.length}))) return;
      if (batch(rows,$("batchAction").value,value)) $("batchEdit").open = false;
    };
    function clearFilters() {
      for (const node of [status,search,project,owner,rank,tag]) node.value = "";
      sort = 5; sortField = undefined; sign = 1; limit = 100;
    }
    function reset(initial="") {
      clearFilters();
      day = today();
      $("planOptions").open = false;
      show("table",initial);
    }
    for (const tab of document.querySelectorAll("[data-plan]")) tab.onclick = () => show(tab.dataset.plan);
    search.oninput=()=>{clearTimeout(debounce);debounce=setTimeout(draw,120);};
    owner.onchange=rank.onchange=tag.onchange=project.onchange=status.onchange=()=>{limit=100;draw();};
    result.onclick = event => {
      const node = event.target.closest("[data-row],button");
      if (!node) return;
      const {shift,day:date,stageFilter,ownerFilter,projectFilter,rankFilter,sort:key,more,create} = node.dataset;
      const row = node.closest("[data-row]");
      if (row) {
        const {task,p} = rows[row.dataset.row];
        return edit(task.id,p);
      }
      if (create!=null) {
        const target = all().find(p=>p.id===(project.value || activeId())) || all()[0];
        if (target) edit(null,target,day);
        return;
      }
      if (stageFilter || ownerFilter || projectFilter || rankFilter) {
        if (stageFilter) status.value=stageFilter;
        if (ownerFilter) owner.value=ownerFilter;
        if (rankFilter) rank.value=rankFilter;
        show("table",projectFilter);
        return;
      }
      if (more!=null) limit+=100;
      if (key!=null) { sign = sort===Number(key) ? -sign : 1; sort=Number(key); sortField=sort>=8 ? columns[sort][0] : undefined; }
      if (date) day=date;
      if (shift!=null) {
        const current = utc(day);
        current.setUTCMonth(current.getUTCMonth()+Number(shift),1);
        if (current.getUTCFullYear()<1 || current.getUTCFullYear()>9999) return;
        day = Number(shift) ? iso(current) : today();
      }
      draw();
      if (date) result.querySelector(`[data-day="${date}"]`)?.focus({preventScroll:true});
    };
    $("csv").onclick = () => {
      draw();
      const data = [columns.map(([name])=>name),...rows.map(row=>columns.map(([,pick])=>pick(row)))];
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([csv(data)],{type:"text/csv;charset=utf-8"}));
      a.download = "flow-"+today()+".csv";
      a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),1000);
    };
    return {render,reset};
  }
  const api = {attach,csv,monthRange,range,summarize};
  if (typeof module !== "undefined" && module.exports) module.exports=api;
  else root.FlowPlanner=api;
})(globalThis);
