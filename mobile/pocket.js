(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const el = selector => document.querySelector(selector);
  const paths = {
    home:"M3 10l9-7 9 7v10H15v-7H9v7H3z",
    page:"M5 3h9l5 5v13H5zM14 3v6h5M9 13h6m-6 4h4",
    basket:"M3 9h18l-2 11H5zM7 9l3-6m7 6-3-6m-4 10v3m4-3v3",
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
  function attach({t,escapeHtml:esc,priorityLabel,projectStats,dueInfo,cachedPreview,statuses,project,moveTask,openTaskModal,render,
    check,editProject,deleteProject,fromTemplate,showHome,view,tags}){
    const viewport=matchMedia("(max-width:860px), (pointer:coarse) and (max-width:1100px)");
    const html=document.documentElement;
    for(const node of document.querySelectorAll("[data-icon]"))node.innerHTML=icon(node.dataset.icon);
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
      const title=tr("Installer Flow","Install Flow");
      install.innerHTML=icon("download")+"<span>"+tr("Installer","Install")+"</span>";
      install.setAttribute("aria-label",title);
      install.title=title;
    }
    function installGuide(){
      if(sheet.open || html.matches(".standalone,.browser-only"))return;
      const apple=/iPhone|iPad|iPod/.test(navigator.userAgent) ||
        (navigator.platform==="MacIntel" && navigator.maxTouchPoints>1);
      const android=/Android/i.test(navigator.userAgent);
      const steps=apple?[
        tr("Dans Safari, touche le bouton Partager.","In Safari, tap Share."),
        tr("Sélectionne « Sur l’écran d’accueil », puis « Ajouter ».","Select Add to Home Screen, then Add.")
      ]:android?[
        tr("Dans un onglet normal de Chrome, touche ⋮ près de la barre d’adresse.","In a regular Chrome tab, tap ⋮ beside the address bar."),
        tr("Choisis « Installer et créer un raccourci » ou « Ajouter à l’écran d’accueil ».","Choose Install and create shortcut or Add to Home screen."),
        tr("Touche « Installer » et confirme.","Tap Install and confirm.")
      ]:[
        tr("Ouvre Flow dans Chrome ou Edge.","Open Flow in Chrome or Edge."),
        tr("Clique sur l’icône d’installation dans la barre d’adresse, puis sur « Installer ».","Click the install icon in the address bar, then Install.")
      ];
      const title=tr("Installer Flow","Install Flow");
      showSheet(title,`<div class="install-guide">
        <div class="install-intro">
          <img src="assets/flow-logo.svg" alt="" width="50" height="50">
          <span>${tr("Retrouve tes projets en un geste, même hors connexion.","Open your projects in one tap, even offline.")}</span>
        </div>
        <div class="install-options">
          <button type="button" id="installPrompt">${icon("download")}${title}</button>
          <p class="install-pending" role="status">${tr("Demande envoyée au navigateur. L’icône peut mettre un moment à apparaître.","Request sent to the browser. The icon may take a little while to appear.")}</p>
          <ol>${steps.map(step=>`<li>${step}</li>`).join("")}</ol>
          ${android?`<div class="install-recovery">
            <strong>${tr("Toujours pas d’icône ?","Still no icon?")}</strong>
            <p>${tr("Ouvre la version web ci-dessous. Dans le menu ⋮ de Chrome, sélectionne « Installer et créer un raccourci », puis « Créer un raccourci » et « Ajouter ».","Open the web version below. In Chrome’s ⋮ menu, select Install and create shortcut, then Create shortcut and Add.")}</p>
            <a href="../connect/web/">${tr("Ouvrir la version web","Open the web version")}</a>
          </div>`:""}
        </div>
        <button type="button" data-close>${tr("Fermer ce guide","Close this guide")}</button>
      </div>`);
      $("installPrompt").onclick=()=>window.requestFlowInstall(installGuide);
    }
    install.onclick=()=>window.requestFlowInstall(installGuide);
    let previousId,filter="all",boardStyle="list",lastLanguage,search=false,latest;
    const workspace=$("workspace"),board=$("board");
    const statusName=id=>capitalize(statuses.find(s=>s.id===id).label);
    const interactive=(id,name,action)=>{
      $(id).innerHTML=icon(name);
      $(id).setAttribute("aria-label",action);
      $(id).title=action;
    };
    try{if(localStorage.getItem("flow.mobile.layout")==="columns")boardStyle="columns";}catch{}
    $("syncJump").onclick=()=>$("firstSync").click();
    const syncIndicator=()=>{
      const msg=$("syncStatus").textContent;
      $("syncJump").setAttribute("aria-label",t("Synchronisation")+" · "+msg);
      $("syncJump").dataset.state=msg===t("À jour")?"ok":msg===t("Désactivée")?"off":"pending";
    };
    new MutationObserver(syncIndicator).observe($("syncStatus"),{childList:true,subtree:true,characterData:true});
    $("shade").onclick=()=>{$("closeSidebarBtn").click();$("closeSettingsBtn").click();};
    const nav=$("viewTabs"),drawer=el(".sidebar"),appearance=el(".appearance-controls");
    drawer.id="projectDrawer";
    function drawerState(){
      const open=drawer.classList.contains("open");
      drawer.inert=viewport.matches&&!open;
      el(".main-area").inert=viewport.matches&&(open||!$("settingsPanel").classList.contains("hidden"));
      $("openSidebarBtn").setAttribute("aria-controls",drawer.id);
      $("openSidebarBtn").setAttribute("aria-expanded",String(open));
      if(open)$("closeSidebarBtn").focus({preventScroll:true});
    }
    const observer=new MutationObserver(drawerState);
    for(const node of [drawer,$("settingsPanel")])observer.observe(node,{attributes:true,attributeFilter:["class"]});
    function layout(){
      html.classList.toggle("pocket",viewport.matches);
      drawer.classList.remove("open");
      if(viewport.matches){
        el(".sync-settings").before(appearance);
        nav.insertBefore($("newTaskBtn"),$("mapMode"));
      }else{
        $("phoneSearch").before(appearance);
        el(".toolbar-group").append($("newTaskBtn"));
      }
      drawerState();
    }
    layout();
    viewport.addEventListener("change",()=>{layout();setSearch(false,false);render();});
    function projects(){
      if(viewport.matches)drawer.classList.add("open");
      else showHome();
    }
    $("switchProject").onclick=el("#canvasName button").onclick=projects;
    $("projectMenu").onclick=()=>{
      const p=project();
      const desc=p.description?'<p>'+esc(p.description)+'</p>':"";
      showSheet(p.name,desc+`<button data-choice="edit">${icon("edit")}${t("Modifier")}</button>
        <button data-choice="template">${icon("columns")}${t("Utiliser comme modèle")}</button>
        <button data-choice="delete" class="danger">${icon("trash")}${t("Supprimer")}</button>`,action=>{
        if(project()?.id!==p.id)return;
        if(action==="edit")editProject(p.id);
        else if(action==="template")fromTemplate(p);
        else deleteProject();
      });
    };
    function setSearch(value,refresh=true){
      search=value;
      workspace.classList.toggle("searching",search);
      $("phoneSearch").setAttribute("aria-pressed",search);
      $("phoneSearch").innerHTML=icon(search?"close":"search");
      $("phoneSearch").setAttribute("aria-label",search?t("Fermer"):t("Rechercher"));
      if(search){window.scrollTo(0,0);$("searchInput").focus();}
      else{
        const changed=$("searchInput").value||$("priorityFilter").value!=="all";
        $("searchInput").value="";$("priorityFilter").value="all";
        if(changed&&refresh)$("priorityFilter").dispatchEvent(new Event("change"));
      }
    }
    $("phoneSearch").onclick=()=>setSearch(!search);
    $("layout").onclick=()=>{
      boardStyle=boardStyle==="list"?"columns":"list";
      try{localStorage.setItem("flow.mobile.layout",boardStyle);}catch{}
      filter="all";render();board.scrollLeft=0;
    };
    function localize(){
      installText();syncIndicator();
      $("languageSelect").options[0].textContent=tr("Automatique","Automatic");
      $("settingsBtn").innerHTML=icon("settings");
      $("openSidebarBtn").innerHTML=icon("menu");
      $("closeSidebarBtn").innerHTML=$("closeSettingsBtn").innerHTML=$("closeModalBtn").innerHTML=icon("close");
      $("phoneSearch").setAttribute("aria-label",search?t("Fermer"):t("Rechercher"));
      lastLanguage=lang();
    }

    function list(){
      if(!viewport.matches)return;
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
      if(!chip||!latest)return;
      filter=chip.dataset.stage;
      list();
      el("#stageChips [aria-pressed=true]").scrollIntoView({block:"nearest",inline:"nearest"});
    };
    function update(p,groups){
      if(lastLanguage!==lang())localize();
      if((p?.id||null)!==previousId){
        previousId=p?.id||null;filter="all";
        setSearch(false,false);
        $("stageChips").scrollLeft=0;
      }
      if(!p){latest=null;return;}
      const stats=projectStats(p), due=dueInfo(p.dueDate);
      el("#canvasName strong").textContent=p.name;
      $("overview").style.setProperty("--project",p.color);
      const pages=view()==="pages",list=view()==="checklist", shopping=p.kind==="shopping";
      el("#switchProject span").textContent=shopping?t("Liste de courses"):p.kind==="notebook"?t("Carnet"):t("Projet");
      $("phoneSummary").textContent=(pages ? t(p.pages?.length===1?"{count} page":"{count} pages",{count:p.pages?.length||0}) :
        t("{done} sur {total}",{done:stats.done,total:stats.total}))+(due.days!==null?"   ·   "+due.label:"");
      const progress=stats.progress;
      $("completion").hidden=pages;
      $("p-value").style.strokeDasharray=progress+" 100";
      el("#completion strong").textContent=progress+"%";
      $("completion").setAttribute("aria-label",t("Progression globale")+" "+progress+"%");
      const action=pages?t("Nouvelle page"):shopping&&list?t("Ajouter un article"):t("Nouvelle tâche");
      el("#newTaskBtn span").textContent=action;
      $("newTaskBtn").setAttribute("aria-label",action);
      $("ideaText").placeholder=list?(shopping?t("Ajouter un article…"):t("Ajouter un élément…")):t("Noter une idée…");
      $("ideaText").setAttribute("aria-label",$("ideaText").placeholder);
      $("searchInput").placeholder=pages?t("Rechercher une page…"):t("Rechercher une tâche…");
      $("searchInput").setAttribute("aria-label",$("searchInput").placeholder);
      latest=groups;
    }
    function card(task){
      const status=statuses.find(s=>s.id===task.status);
      const due=dueInfo(task.dueDate);
      const count=task.checklist.length;
      const files=task.attachments?.length;
      return `<article class="task-card p-card" data-task-id="${esc(task.id)}" style="--stage:${status.color}">
        <div class="p-line">
          <button type="button" class="p-state" role="checkbox" aria-checked="${task.status==="done"}" aria-label="${esc(task.title)}"><span>${status.id==="done"?icon("check"):""}</span></button>
          <h3 class="task-title">${esc(task.title)}</h3>
          <button type="button" class="task-menu" aria-label="${esc(t("Modifier {title}",{title:task.title}))}">${icon("more")}</button>
          <span class="touch-grip" aria-hidden="true">⠿</span>
        </div>
        ${task.description?'<p class="task-description">'+esc(cachedPreview(task))+'</p>':""}
        ${tags(task)}<div class="p-meta">
          <button class="p-tag" type="button">${statusName(status.id)}${icon("down")}</button>
          <span class="p-priority priority-${task.priority}">${capitalize(priorityLabel(task.priority))}</span>
          ${task.owner?`<span>${esc(task.owner)}</span>`:""}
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
      if(e.target.closest(".p-state"))check(id);
      else if(e.target.closest(".p-tag")){
        showSheet(task.title,statuses.map(s=>`<button data-choice="${s.id}" aria-pressed="${task.status===s.id}">
          <i style="background:${s.color}"></i>${statusName(s.id)}${s.id===task.status?icon("check"):""}</button>`).join(""),action=>{
            if(project()?.id===p.id&&project().tasks.find(row=>row.id===id)===task)moveTask(id,action);
          });
      }else if(!e.target.closest(".touch-grip"))openTaskModal(id);
      return true;
    }
    function showCreated(id){
      setSearch(false);
      if(!viewport.matches||!latest||view()!=="columns")return;
      filter="all";list();
      const last=board.querySelector('[data-status="todo"] .p-card:last-child');
      if(last?.dataset.taskId===id){
        last.scrollIntoView({block:"nearest",inline:"nearest"});
        last.classList.add("p-recent");
        setTimeout(()=>last.classList.remove("p-recent"),1800);
      }
    }
    const modalObserver=new MutationObserver(()=>{
      if($("modalBackdrop").classList.contains("hidden"))return;
      el(".modal").scrollTop=0;
      if(viewport.matches&&$("taskDescriptionField")){
        el('label[for="taskDescriptionField"]').textContent=t("DESCRIPTION");
        $("taskDescriptionField").placeholder=tr("Notes, liens, détails…","Notes, links, details…");
        el("#attachmentEditor .form-hint").textContent=tr("25 Mo maximum par fichier.","Up to 25 MB per file.");
      }
    });
    modalObserver.observe($("modalBackdrop"),{attributes:true,attributeFilter:["class"]});
    return {get compact(){return viewport.matches;},update,handleCard,card,showCreated,list,setSearch,installGuide};
  }
  window.FlowPocket={attach,icon};
})();