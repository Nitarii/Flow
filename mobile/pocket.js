(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const el = selector => document.querySelector(selector);
  const paths = {
    menu:"M3 5.5h18M3 12h14M3 18.5h18",
    settings:"M3 7h3m5 0h10M3 17h10m5 0h3M11 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M18 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0",
    down:"M6 9l6 6 6-6", right:"M9 6l6 6-6 6", plus:"M12 5v14M5 12h14",
    download:"M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4",
    folder:"M3 6q0-2 2-2h5l3 3h6q2 0 2 2v9q0 2-2 2H5q-2 0-2-2zM3 10h18",
    tasks:"M3 6l2 2 4-5m3 3h9M3 15l2 2 4-5m3 3h9M12 20h6",
    map:"M3 3h8v7H3zM14 14h7v7h-7zM7 10v5q0 3 3 3h4",
    search:"M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6",
    columns:"M3 4h18v16H3zM9 4v16M15 4v16", list:"M4 5h.5M4 12h.5M4 19h.5M9 5h12M9 12h12M9 19h12",
    close:"M6 6l12 12M6 18 18 6", bulb:"M9 17c0-3-4-4-4-8a7 7 0 0 1 14 0c0 4-4 5-4 8zM10 21h4",
    check:"M5 12l5 5L20 6", send:"M5 12h14m-6-6 6 6-6 6",
    clip:"M8 13l7-7a2 2 0 0 1 3 3l-9 9a4 4 0 0 1-6-6l9-9a6 6 0 0 1 9 9L11 22",
    calendar:"M3 6h18v15H3zM3 10h18M8 3v5m8-5v5", edit:"M4 16L17 3l4 4-13 13-5 1zM14 6l4 4",
    trash:"M4 7h16M9 7V4h6v3m-9 0 1 14h10l1-14M10 11v6m4-6v6",
    sync:"M3 10a9 9 0 0 1 15-4l2 2m0-5v5h-5m6 6a9 9 0 0 1-15 4l-2-2m0 5v-5h5",
    more:"M5 12h.1m6.9 0h.1m6.9 0h.1", import:"M12 3v11m-5-5 5 5 5-5M3 13v7h18v-7",
    tickbox:"M4 4h16v16H4zM8 12l3 3 5-6", wave:"M2 14c6 0 5-7 10-7s4 7 10 7"
  };
  const icon = key => `<svg class="pi" viewBox="0 0 24 24" aria-hidden="true"><path stroke-width="${key==="more"?3.6:1.9}" d="${paths[key]}"/></svg>`;
  const heroArt = `<svg class="flow-lines" viewBox="0 0 360 150" preserveAspectRatio="none" aria-hidden="true">
    ${Array.from({length:15},(_,i)=>`<path d="M -10 ${124+i*4} C 130 ${209-i*4},170 ${69+i*7},256 ${119+i*2} S 328 ${71+i*4},382 ${78-i*4}"/>`).join("")}</svg>`;
  const onboarding = `<svg viewBox="0 0 328 215" class="welcome-art" fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="glass" x2="1" y2="1"><stop stop-color="#323d51"/><stop offset="1" stop-color="#192032"/></linearGradient>
      <linearGradient id="ribbon"><stop stop-color="#68e5c4"/><stop offset="1" stop-color="#b39bff"/></linearGradient>
      <pattern id="dots" width="17" height="17" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.2" fill="currentColor" opacity=".18"/></pattern>
    </defs>
    <rect x="11" y="12" width="306" height="187" rx="60" fill="url(#dots)"/>
    <path d="M13 163C87 177 33 51 115 51S242 219 263 120S322 52 305 31" stroke="url(#ribbon)" stroke-width="2.6" stroke-dasharray="4 7" stroke-linecap="round"/>
    <g transform="rotate(-11 160 110)">
      <rect x="61" y="45" width="198" height="114" rx="22" fill="#604aba" stroke="#9786f9"/>
      <rect x="76" y="59" width="81" height="6" rx="3" fill="#ab9ff6"/>
    </g>
    <g transform="rotate(6 164 112)">
      <rect x="69" y="59" width="198" height="114" rx="21" fill="url(#glass)" stroke="#66758c"/>
      <circle cx="99" cy="92" r="11" fill="#62dcc0"/>
      <path d="M94 92l4 4 6-8" stroke="#143335" stroke-width="2.3" stroke-linecap="round"/>
      <path d="M124 92h96" stroke="#e0e6f4" stroke-width="8" stroke-linecap="round"/>
      <path d="M93 124h152" stroke="#536077" stroke-width="6" stroke-linecap="round"/>
      <rect x="89" y="139" width="51" height="15" rx="7.5" fill="#ae9cf8"/>
      <rect x="147" y="139" width="28" height="15" rx="7.5" fill="#46546f"/>
    </g>
    <circle cx="64" cy="171" r="24" fill="#92eddb"/><path d="M54 171h20m-10-10v20" stroke="#0e3036" stroke-width="3.5" stroke-linecap="round"/>
    <path d="M255 19q2 21 21 21-19 2-21 22-2-20-21-22 19 0 21-21" fill="#b9aaff"/>
  </svg>`;

  function attach({t,escapeHtml:esc,priorityLabel,projectStats,dueInfo,cachedPreview,statuses,project,moveTask,openTaskModal,render}){
    const viewport=matchMedia("(max-width:860px), (pointer:coarse) and (max-width:1100px)");
    const html=document.documentElement;
    const pocket=viewport.matches;
    const lang=()=>window.FlowI18n.language;
    const tr=(fr,en)=>lang()==="fr"?fr:en;
    const capitalize=label=>label.charAt(0)+label.slice(1).toLowerCase();
    const sheet=document.createElement("dialog");
    sheet.id="phoneDialog";
    document.body.append(sheet);
    const install=document.createElement("button");
    install.id="installFlow";
    $("settingsBtn").before(install);
    function showSheet(title,content,actions){
      sheet.innerHTML=`<header><h2 id="sheetTitle">${esc(title)}</h2><button class="plain" data-close aria-label="${t("Fermer")}">${icon("close")}</button></header>${content}`;
      sheet.setAttribute("aria-labelledby","sheetTitle");
      sheet.onclick=e=>{
        if(e.target.closest("[data-close]")||(e.target===sheet&&e.clientY<sheet.getBoundingClientRect().top))return sheet.close();
        const key=e.target.closest("[data-choice]")?.dataset.choice;
        if(key){sheet.close();actions?.(key);}
      };
      sheet.showModal();
    }
    function installText(){
      install.innerHTML=icon("download")+"<span>"+tr("Installer","Install")+"</span>";
      install.setAttribute("aria-label",tr("Installer Flow","Install Flow"));
    }
    installText();
    install.onclick=()=>window.requestFlowInstall(()=>{
      const apple=/iPhone|iPad|iPod/.test(navigator.userAgent);
      const steps=apple?[tr("Ouvre Flow dans Safari et touche Partager.","Open Flow in Safari and tap Share."),tr("Choisis Sur l’écran d’accueil, puis Ajouter.","Choose Add to Home Screen, then Add.")]:
        [tr("Ouvre Flow dans Chrome et touche le menu ⋮.","Open Flow in Chrome and tap the ⋮ menu."),
         tr("Choisis « Installer et créer un raccourci » ou « Ajouter à l’écran d’accueil ».","Select Install and create shortcut or Add to Home screen."),
         tr("Confirme avec « Installer » ou « Ajouter ».","Tap Install or Add to confirm.")];
      showSheet(tr("Installer Flow","Install Flow"),'<ol>'+steps.map(step=>'<li>'+step+'</li>').join("")+'</ol>');
    });
    if(!pocket)return {compact:false,update:installText,handleCard:()=>false,launch:()=>{},showCreated:()=>{}};
    html.classList.add("pocket");
    let previousId,filter="all",boardStyle="list",lastLanguage,search=false;
    const workspace=$("workspace"),board=$("board");
    const statusName=id=>capitalize(statuses.find(s=>s.id===id).label);
    const interactive=(id,name,action)=>{
      $(id).innerHTML=icon(name);
      $(id).setAttribute("aria-label",action);
    };
    try{if(localStorage.getItem("flow.mobile.layout")==="columns")boardStyle="columns";}catch{}
    el(".topbar-left").insertAdjacentHTML("beforeend",'<div class="p-brand"><img src="assets/flow-logo.svg" width="34" height="34" alt="">Flow</div>');
    install.before(Object.assign(document.createElement("button"),{id:"syncJump",className:"plain"}));
    $("syncJump").innerHTML=icon("sync")+"<i></i>";
    $("syncJump").onclick=()=>$("firstSync").click();
    const syncIndicator=()=>{
      const msg=$("syncStatus").textContent;
      $("syncJump").setAttribute("aria-label",t("Synchronisation")+" · "+msg);
      $("syncJump").dataset.state=msg===t("À jour")?"ok":msg===t("Désactivée")?"off":"pending";
    };
    new MutationObserver(syncIndicator).observe($("syncStatus"),{childList:true,subtree:true,characterData:true});
    el(".settings-language").before(el(".appearance-controls"));
    el(".main-area").insertAdjacentHTML("beforebegin",'<button id="shade" tabindex="-1" aria-hidden="true"></button>');
    $("shade").onclick=()=>{$("closeSidebarBtn").click();$("closeSettingsBtn").click();};
    el(".empty-orbit").outerHTML=onboarding;
    const nav=document.createElement("nav");
    nav.id="phoneNav";
    workspace.append(nav);
    const searchToggle=Object.assign(document.createElement("button"),{id:"phoneSearch"});
    const drawerButton=Object.assign(document.createElement("button"),{id:"phoneProjects"});
    $("openSidebarBtn").innerHTML=icon("menu");
    const drawer=el(".sidebar");
    drawer.id="projectDrawer";
    function drawerState(){
      const open=drawer.classList.contains("open");
      drawer.inert=!open;
      el(".main-area").inert=open;
      for(const btn of [drawerButton,$("openSidebarBtn")]){
        btn.setAttribute("aria-controls",drawer.id);
        btn.setAttribute("aria-expanded",String(open));
      }
      if(open&&history.state?.flowPanel!=="projects"){
        history.pushState({flowPanel:"projects"},"");
        $("closeSidebarBtn").focus({preventScroll:true});
      }else if(!open&&history.state?.flowPanel==="projects"){
        history.back();
      }
    }
    function openProjects(){
      $("settingsPanel").classList.add("hidden");
      drawer.classList.add("open");
    }
    drawerButton.onclick=openProjects;
    window.addEventListener("popstate",()=>drawer.classList.remove("open"));
    new MutationObserver(drawerState).observe(drawer,{attributes:true,attributeFilter:["class"]});
    drawerState();
    nav.append(drawerButton,$("columnsMode"),$("newTaskBtn"),$("mapMode"),searchToggle);
    el(".project-hero").insertAdjacentHTML("beforebegin",`<section id="overview">${heroArt}
      <div class="p-overview-copy"><button id="switchProject"><i></i><span></span>${icon("down")}</button>
      <h1 id="phoneTitle"></h1><div id="phoneSummary"></div></div>
      <button id="projectMenu">${icon("more")}</button>
      <div id="completion"><svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="27"/><circle id="p-value" cx="32" cy="32" r="27" pathLength="100"/></svg><strong></strong></div>
    </section>
    <div id="canvasName"><button>${icon("folder")}<strong></strong>${icon("down")}</button></div>`);
    $("switchProject").onclick=el("#canvasName button").onclick=openProjects;
    $("projectMenu").onclick=()=>{
      const p=project();
      const desc=p.description?'<p>'+esc(p.description)+'</p>':"";
      showSheet(p.name,desc+`<button data-choice="edit">${icon("edit")}${t("Modifier")}</button>
        <button data-choice="delete" class="danger">${icon("trash")}${t("Supprimer")}</button>`,action=>{
        if(project()?.id===p.id)$(action+"ProjectBtn").click();
      });
    };
    $("quickIdea").insertAdjacentHTML("afterbegin",icon("bulb"));
    el("#quickIdea button").innerHTML=icon("send");
    board.insertAdjacentHTML("beforebegin",`<div id="taskBar"><h2></h2><button id="layout" class="plain"></button></div>
      <div id="stageChips"></div><div id="noMatch" hidden></div>`);
    function setSearch(value,refresh=true){
      search=value;
      workspace.classList.toggle("searching",search);
      searchToggle.setAttribute("aria-pressed",search);
      if(search){window.scrollTo(0,0);$("searchInput").focus();}
      else{
        const changed=$("searchInput").value||$("priorityFilter").value!=="all";
        $("searchInput").value="";$("priorityFilter").value="all";
        if(changed&&refresh)$("priorityFilter").dispatchEvent(new Event("change"));
      }
    }
    searchToggle.onclick=()=>setSearch(!search);
    $("columnsMode").addEventListener("click",()=>{setSearch(false,false);filter="all";$("stageChips").scrollLeft=0;},true);
    $("mapMode").addEventListener("click",()=>setSearch(false,false),true);
    $("layout").onclick=()=>{
      boardStyle=boardStyle==="list"?"columns":"list";
      try{localStorage.setItem("flow.mobile.layout",boardStyle);}catch{}
      filter="all";render();board.scrollLeft=0;
    };
    document.addEventListener("keydown",event=>{
      if(event.key==="Escape"&&search&&$("modalBackdrop").classList.contains("hidden")&&!sheet.open)setSearch(false);
      if(event.key==="/"&&!event.target.matches("input,textarea,select")&&$("modalBackdrop").classList.contains("hidden"))setSearch(true);
    },true);
    function localize(){
      installText();syncIndicator();
      $("languageSelect").options[0].textContent=tr("Automatique (langue du téléphone)","Automatic (system language)");
      $("settingsBtn").innerHTML=icon("settings");
      $("closeSidebarBtn").innerHTML=$("closeSettingsBtn").innerHTML=$("closeModalBtn").innerHTML=icon("close");
      $("firstSync").innerHTML=icon("sync")+tr("Relier mon PC","Link my PC");
      $("firstImport").innerHTML=icon("import")+tr("Importer une sauvegarde","Import backup");
      $("emptyCreateBtn").innerHTML=icon("plus")+t("Créer un projet");
      el("#emptyState h1").textContent=tr("Bienvenue dans Flow","Welcome to Flow");
      el("#emptyState p").textContent=tr("Retrouve les projets de ton PC ou crée ton premier projet ici.","Bring your projects over from your PC or start a new one here.");
      el("#switchProject span").textContent=tr("Projet actif","Active project");
      $("projectMenu").setAttribute("aria-label",t("Paramètres du projet"));
      for(const [id,key,label] of [["phoneProjects","folder",tr("Projets","Projects")],["columnsMode","tasks",tr("Tâches","Tasks")],
        ["newTaskBtn","plus",t("Nouvelle tâche")],["mapMode","map",tr("Tableau","Canvas")],["phoneSearch","search",tr("Recherche","Search")]]){
        interactive(id,key,label);
        if(id!=="newTaskBtn")$(id).append(document.createTextNode(label));
      }
      nav.setAttribute("aria-label",tr("Navigation principale","Main navigation"));
      lastLanguage=lang();
    }

    let latest;
    function list(){
      const columns=boardStyle==="columns";
      workspace.classList.toggle("p-columns",columns);
      interactive("layout",columns?"list":"columns",columns?tr("Afficher la liste","Show list"):t("Colonnes"));
      const counts=Object.entries(latest);
      const total=counts.reduce((sum,[,tasks])=>sum+tasks.length,0);
      el("#taskBar h2").textContent=tr("Mes tâches","My tasks")+"  ·  "+total;
      const out=[["all",tr("Toutes","All")],...statuses.map(s=>[s.id,statusName(s.id)])];
      const markup=out.map(([id,label])=>`<button data-stage="${id}" aria-pressed="${id===filter}">${label}</button>`).join("");
      if(list.html!==markup){$("stageChips").innerHTML=markup;list.html=markup;}
      for(const [status,tasks] of counts){
        const column=board.querySelector('[data-status="'+status+'"]');
        if(column)column.hidden=!columns&&(!tasks.length||filter!=="all"&&status!==filter);
      }
      const empty=filter==="all"?!total:!latest[filter]?.length;
      $("noMatch").hidden=columns||!empty;
      if(empty&&!columns){
        const filtering=$("searchInput").value||$("priorityFilter").value!=="all";
        $("noMatch").innerHTML=icon("tickbox")+"<p>"+(filtering?t("Aucune tâche ne correspond aux filtres."):tr("Aucune tâche ici pour le moment.","No tasks here yet."))+'</p><button class="ghost-button">'+(filtering?tr("Effacer les filtres","Clear filters"):t("Ajouter une tâche"))+"</button>";
        $("noMatch").querySelector("button").onclick=()=>filtering?setSearch(false):openTaskModal(null,filter==="all"?"todo":filter);
      }
    }
    $("stageChips").onclick=e=>{
      const chip=e.target.closest("[data-stage]");
      if(!chip)return;
      filter=chip.dataset.stage;
      list();
      el("#stageChips [aria-pressed=true]").scrollIntoView({block:"nearest",inline:"nearest"});
    };
    function update(p,groups){
      if(lastLanguage!==lang())localize();
      if(!p){previousId=null;latest=null;return;}
      if(p.id!==previousId){
        previousId=p.id;filter="all";search=false;
        workspace.classList.remove("searching");
        searchToggle.setAttribute("aria-pressed","false");
        $("stageChips").scrollLeft=0;
      }
      const stats=projectStats(p);
      const due=dueInfo(p.dueDate);
      $("phoneTitle").textContent=el("#canvasName strong").textContent=p.name;
      $("overview").style.setProperty("--project",p.color);
      $("phoneSummary").textContent=stats.done+" / "+stats.total+" "+tr("terminées","done")+(due.days!==null?"   ·   "+due.label:"");
      $("p-value").style.strokeDasharray=stats.progress+" 100";
      el("#completion strong").textContent=stats.progress+"%";
      $("completion").setAttribute("aria-label",t("Progression globale")+" "+stats.progress+"%");
      latest=groups;
    }
    function card(task){
      const status=statuses.find(s=>s.id===task.status);
      const due=dueInfo(task.dueDate);
      const count=task.checklist.length;
      const files=task.attachments?.length;
      return `<article class="task-card p-card" data-task-id="${esc(task.id)}" style="--stage:${status.color}">
        <div class="p-line">
          <button type="button" class="p-state" aria-label="${t("ÉTAPE")} · ${status.label}"><span>${status.id==="done"?icon("check"):""}</span></button>
          <h3 class="task-title">${esc(task.title)}</h3>
          <button type="button" class="task-menu" aria-label="${esc(t("Modifier {title}",{title:task.title}))}">${icon("more")}</button>
          <span class="touch-grip" aria-hidden="true">⠿</span>
        </div>
        ${task.description?'<p class="task-description">'+esc(cachedPreview(task))+'</p>':""}
        <div class="p-meta">
          <button class="p-tag" type="button">${statusName(status.id)}${icon("down")}</button>
          <span class="p-priority priority-${task.priority}">${capitalize(priorityLabel(task.priority))}</span>
          ${files?"<span>"+icon("clip")+files+"</span>":""}
          ${count?"<span>"+icon("tickbox")+task.checklist.filter(item=>item.done).length+"/"+count+"</span>":""}
          ${due.days!==null?'<span class="'+(due.overdue&&task.status!=="done"?"late":"")+'">'+icon("calendar")+due.label+"</span>":""}
        </div>
      </article>`;
    }
    function handleCard(e){
      const node=e.target.closest(".p-card");
      if(!node)return false;
      const p=project(),id=node.dataset.taskId;
      const task=p.tasks.find(task=>task.id===id);
      if(!task)return true;
      if(e.target.closest(".p-state,.p-tag")){
        showSheet(task.title,statuses.map(s=>`<button data-choice="${s.id}" aria-pressed="${task.status===s.id}">
          <i style="background:${s.color}"></i>${statusName(s.id)}${s.id===task.status?icon("check"):""}</button>`).join(""),action=>{
            if(project()?.id===p.id&&project().tasks.find(row=>row.id===id)===task)moveTask(id,action);
          });
      }else if(!e.target.closest(".touch-grip"))openTaskModal(id);
      return true;
    }
    function showCreated(id){
      setSearch(false);
      if(!latest||workspace.classList.contains("mapping"))return;
      filter="all";list();
      const last=board.querySelector('[data-status="todo"] .p-card:last-child');
      if(last?.dataset.taskId===id){
        last.scrollIntoView({block:"nearest",inline:"nearest"});
        last.classList.add("p-recent");
        setTimeout(()=>last.classList.remove("p-recent"),1800);
      }
    }
    function launch(){
      const action=new URL(location.href).searchParams.get("action");
      if(!["idea","task"].includes(action))return;
      history.replaceState(null,"",location.pathname);
      if(!project()){ $("emptyCreateBtn").click();return; }
      if(action==="task"){openTaskModal();return;}
      if(workspace.classList.contains("mapping"))$("columnsMode").click();
      $("ideaText").focus();
      $("ideaText").scrollIntoView({block:"center"});
    }
    const modalObserver=new MutationObserver(()=>{
      if($("modalBackdrop").classList.contains("hidden"))return;
      el(".modal").scrollTop=0;
      if($("taskDescriptionField")){
        el('label[for="taskDescriptionField"]').textContent=t("DESCRIPTION");
        $("taskDescriptionField").placeholder=tr("Notes, liens, détails…","Notes, links, details…");
        el("#attachmentEditor .form-hint").textContent=tr("25 Mo maximum par fichier.","Up to 25 MB per file.");
      }
    });
    modalObserver.observe($("modalBackdrop"),{attributes:true,attributeFilter:["class"]});
    return {compact:true,update,handleCard,card,showCreated,launch,list};
  }
  window.FlowPocket={attach};
})();