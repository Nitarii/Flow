(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const W = 238, H = 134, clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const xy = (x,y) => ({x:clamp(Math.round(x),-1e6,1e6), y:clamp(Math.round(y),-1e6,1e6)});
  const icons = {
    move:"M4 3l6 18 2-8 8-2z", link:"M10 14l4-4M7 11l-2 2a4 4 0 0 0 6 6l3-3M17 13l2-2a4 4 0 0 0-6-6l-3 3",
    pen:"M4 16L17 3l4 4-13 13-5 1zM14 6l4 4", erase:"M10 20H7l-5-5L14 3l7 7-10 10H9m-3-9 7 7m-2 2h10",
    undo:"M9 5l-6 6 6 6M3 11h11q7 0 7 8", fit:"M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"
  };
  function attach({t, esc, statuses, active, save, open, change, refresh, uid}) {
    const surface=$("surface"), plane=$("plane"), ink=$("ink"), nodes=$("nodes"), tools=$("tools");
    const views=new Map(), history=[];
    let project, positions, visible, view, gesture, source, frame, selected, editingPoint;
    let mode="move", color="#7395ff", signature="", currentId, layoutCols=3;
    const pointers=new Map();
    function isOpen(id) {
      if (!id) return false;
      if (!views.has(id)) {
        let enabled=false;
        try {enabled=localStorage.getItem("flow.view."+id)==="map";} catch {}
        views.set(id,{enabled,x:28,y:30,z:1});
      }
      return views.get(id).enabled;
    }
    function choose(enabled) {
      const id=active()?.id;
      if (!id) return;
      isOpen(id);
      views.get(id).enabled=enabled;
      try {localStorage.setItem("flow.view."+id,enabled?"map":"columns");} catch {}
      window.scrollTo(0,0);
      refresh();
    }
    $("columnsMode").onclick=()=>choose(false);
    $("mapMode").onclick=()=>choose(true);
    function toolbar() {
      const labels={move:t("Déplacer"),link:t("Relier"),pen:t("Dessiner"),erase:t("Gomme"),undo:t("Annuler le tracé ou le déplacement"),fit:t("Tout afficher")};
      tools.innerHTML=Object.entries(icons).map(([id,path])=>
        `<button data-tool="${id}" title="${labels[id]}" aria-label="${labels[id]}" ${id==="undo"&&!history.length?"disabled":""}
          ${["fit","undo"].includes(id)?"":'aria-pressed="'+(mode===id)+'"'}><svg viewBox="0 0 24 24"><path d="${path}"/></svg>${["move","link","pen","erase"].includes(id)?'<span>'+labels[id]+'</span>':""}</button>`
        +(id==="pen"&&mode==="pen"?`<input type="color" value="${color}" aria-label="${t("Couleur du trait")}">`:"")).join("");
      surface.dataset.tool=mode;
      $("mapHint").textContent=mode==="link"?(source?t("Choisis la tâche d’arrivée"):t("Choisis deux tâches à relier")):
        mode==="erase"?t("Touche un fil ou un trait pour l’effacer"):mode==="pen"?t("Dessine sur le fond du tableau"):
        !visible.length?t("Ajoute une tâche ou modifie les filtres"):t("Glisse le fond pour naviguer · % pour tout voir");
    }
    tools.oninput=e=>{if(e.target.type==="color")color=e.target.value;};
    tools.onclick=e=>{
      const id=e.target.closest("button")?.dataset.tool;
      if(!id)return;
      if(id==="fit")return fit();
      if(id==="undo")return undo();
      mode=id; source=null; toolbar(); paint();
    };
    function render(p,tasks) {
      const enabled=isOpen(p?.id);
      $("studio").classList.toggle("hidden",!enabled);
      $("workspace").classList.toggle("mapping",enabled);
      $("board").classList.toggle("hidden",enabled);
      $("mapMode").setAttribute("aria-pressed",enabled);
      $("columnsMode").setAttribute("aria-pressed",!enabled);
      gesture=null; pointers.clear();
      if (currentId!==p?.id || (!enabled && project)) {
        history.length=0; mode="move"; source=selected=null;
        currentId=p?.id; signature=""; nodes.replaceChildren(); ink.replaceChildren();ink.cache=ink.byNode=null;
      }
      if(!enabled){ project=null;visible=positions=null; return false; }
      project=p; view=views.get(p.id);
      if(!view.cols) view.cols=Math.max(1,Math.floor((surface.clientWidth+4)/(W+36)));
      layoutCols=view.cols;
      positions=new Map(p.tasks.map((task,i)=>[task.id,task.point||{x:i%layoutCols*(W+36),y:Math.floor(i/layoutCols)*(H+38)}]));
      visible=tasks;
      if(!tasks.some(task=>task.id===source))source=null;
      const filter=[$("searchInput").value,$("priorityFilter").value].join("\n");
      if((!signature && p.tasks.some(t=>t.point)) || (filter!==signature && (filter!=="\nall" || signature)))fit();
      signature=filter;
      toolbar(); paint();
      return true;
    }
    function materialize(p) {
      return {...p,tasks:p.tasks.map(task=>task.point?task:{...task,point:positions.get(task.id)})};
    }
    function add(p,task) {
      if(!isOpen(p.id)){
        const pinned=p.tasks.filter(t=>t.point);
        if(pinned.length){
          const y=pinned.reduce((bottom,t)=>Math.max(bottom,t.point.y+H+38),0);
          task={...task,point:xy(0,y)};
        }
        return {...p,tasks:[...p.tasks,task]};
      }
      const center=world(surface.clientWidth/2,surface.clientHeight/2);
      let point=editingPoint||xy(center.x-W/2,center.y-H/2);
      if(!editingPoint) {
        const used=Array.from(positions.values());
        for(let i=0;i<32 && used.some(q=>Math.abs(q.x-point.x)<W && Math.abs(q.y-point.y)<H);i++)
          point=xy(point.x+34,point.y+38);
      }
      const prev=materialize(p);
      if(!editingPoint){view.x=surface.clientWidth/2-(point.x+W/2)*view.z;view.y=surface.clientHeight/2-(point.y+H/2)*view.z;}
      selected=task.id;
      return {...prev,tasks:[...prev.tasks,{...task,point}]};
    }
    function commit(changes,reverse) {
      const p=active();
      if(!p||p!==project)return;
      if(save({...materialize(p),...changes})) {
        history.push(reverse); if(history.length>40) history.shift();
        refresh();
      } else paint();
    }
    function undo(){
      const entry=history.at(-1);
      if(!entry||!project)return;
      const next=entry(project);
      if(next && save(next)){history.pop();refresh();}
    }
    function toggleLink(from,to) {
      if(from===to)return;
      const prev=project.links||[];
      const rest=prev.filter(l=>l.from!==from||l.to!==to);
      commit({links:rest.length===prev.length?[...prev,{from,to}]:rest},p=>({...p,links:prev}));
    }
    function world(x,y){return xy((x-view.x)/view.z,(y-view.y)/view.z);}
    function local(e) {const r=surface.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top};}
    function zoom(z,x=surface.clientWidth/2,y=surface.clientHeight/2) {
      const k=clamp(z,.08,2.5);
      view.x=x+(view.x-x)*k/view.z;view.y=y+(view.y-y)*k/view.z;view.z=k;
      schedule();
    }
    function fit() {
      let x=Infinity,y=Infinity,r=-Infinity,b=-Infinity;
      function include(a,c){x=Math.min(x,a);y=Math.min(y,c);r=Math.max(r,a);b=Math.max(b,c);}
      for(const task of visible){const q=positions.get(task.id);include(q.x,q.y);include(q.x+W,q.y+H);}
      if(visible.length===project.tasks.length)
        for(const s of project.strokes||[])for(let i=0;i<s.xy.length;i+=2)include(s.xy[i],s.xy[i+1]);
      if(!isFinite(x)) {Object.assign(view,{z:1,x:28,y:30});return schedule();}
      view.z=clamp(Math.min((surface.clientWidth-48)/(r-x||1),(surface.clientHeight-100)/(b-y||1)),.08,1.15);
      view.x=(surface.clientWidth-(r+x)*view.z)/2; view.y=(surface.clientHeight-45-(b+y)*view.z)/2;
      schedule();
    }
    $("zoomIn").onclick=()=>zoom(view.z*1.25);
    $("zoomOut").onclick=()=>zoom(view.z/1.25);
    $("fit").onclick=fit;
    surface.addEventListener("wheel",e=>{
      e.preventDefault(); if(gesture)return;
      const q=local(e);zoom(view.z*Math.exp(-e.deltaY*.0015),q.x,q.y);
    },{passive:false});
    function schedule(){if(!frame)frame=requestAnimationFrame(()=>{frame=0;if(project)paint();});}
    function point(id){return gesture?.kind==="move"&&gesture.id===id?gesture.at:positions.get(id);}
    function route(a,b) {
      let dx=b.x-a.x,dy=b.y-a.y;
      const side=Math.abs(dx)/W>Math.abs(dy)/H, sx=side?Math.sign(dx):0, sy=side?0:Math.sign(dy);
      const x=a.x+W*(1+sx)/2,y=a.y+H*(1+sy)/2,r=b.x+W*(1-sx)/2,u=b.y+H*(1-sy)/2;
      const k=Math.max(20,Math.abs(side?r-x:u-y)/2);
      return "M"+x+" "+y+"C"+[x+sx*k,y+sy*k,r-sx*k,u-sy*k,r,u].join(" ");
    }
    function stroke(s,i) {
      return `<path data-stroke="${i}" d="M${s.xy.join(" ")}" stroke="${s.color}"/>`;
    }
    function paint() {
      const {x,y,z}=view;
      const right=surface.clientWidth,bottom=surface.clientHeight;
      plane.style.transform=`translate3d(${x}px,${y}px,0) scale(${z})`;
      surface.style.backgroundPosition=`${x}px ${y}px`;
      surface.style.backgroundSize= Math.max(12,z*24)+"px "+Math.max(12,z*24)+"px";
      $("fit").textContent=Math.round(z*100)+"%";
      const key=[project,visible];
      if(!ink.cache || key.some((v,i)=>v!==ink.cache[i])) {
        const inFilter=new Set(visible.map(a=>a.id));
        let paths='<defs><marker id="arrow" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto"><path fill="var(--accent-strong)" stroke="none" d="M0 0L7 3.5 0 7Z"/></marker></defs>';
        (project.links||[]).forEach(({from,to},i)=>{
          if(inFilter.has(from)&&inFilter.has(to))paths+=`<path class="wire" data-wire="${i}" d="${route(point(from),point(to))}" marker-end="url(#arrow)"/>`;
        });
        const lines=project.strokes||[];
        ink.innerHTML=paths+lines.map(stroke).join("")+'<path id="fresh"/>';
        ink.cache=key;
        ink.byNode=new Map();
        for(const wire of ink.querySelectorAll(".wire")){
          const link=project.links[wire.dataset.wire];
          for(const id of [link.from,link.to]){
            if(!ink.byNode.has(id))ink.byNode.set(id,[]);
            ink.byNode.get(id).push({wire,link});
          }
        }
        ink.moved=null;
      }
      const moved=gesture?.kind==="move"?gesture.id:null;
      if(moved||ink.moved)for(const {wire,link} of ink.byNode.get(moved||ink.moved)||[]){
        wire.setAttribute("d",route(point(link.from),point(link.to)));
      }
      ink.moved=moved;
      if(gesture?.kind==="pen") {
        $("fresh").setAttribute("d","M"+gesture.line.xy.join(" "));
        $("fresh").setAttribute("stroke",gesture.line.color);
      }else $("fresh").removeAttribute("d");
      const prev=new Map(Array.from(nodes.children,n=>[n.dataset.node,n]));
      for(const task of visible){
        const q=point(task.id);
        if((q.x+W)*z+x < -60 || q.x*z+x>right+60 || (q.y+H)*z+y < -60 || q.y*z+y>bottom+60)continue;
        let n=prev.get(task.id);
        if(!n){n=document.createElement("article");n.dataset.node=task.id;nodes.appendChild(n);}
        prev.delete(task.id);
        n.style.transform=`translate(${q.x}px,${q.y}px)`;
        n.classList.toggle("chosen",task.id===(source||selected));
        if(n.task===task&&n.lang===document.documentElement.lang)continue;
        n.task=task;n.lang=document.documentElement.lang;
        n.style.setProperty("--status",statuses.find(s=>s.id===task.status).color);
        const count=task.checklist.length;
        n.innerHTML=`<header><select aria-label="${t("ÉTAPE")}">${statuses.map(s=>'<option value="'+s.id+'" '+(task.status===s.id?"selected":"")+'>'+s.label+'</option>').join("")}</select>
          <button aria-label="${esc(t("Modifier {title}",{title:task.title}))}">•••</button></header>
          <strong>${esc(task.title)}</strong><small>${count?"✓ "+task.checklist.filter(i=>i.done).length+"/"+count+"  ":""}${esc(task.description.slice(0,100))}</small>`;
      }
      prev.forEach(n=>n.remove());
    }

    nodes.onchange=e=>change(e.target.closest("article").dataset.node,e.target.value);
    nodes.onclick=e=>{if(e.target.closest("button"))open(e.target.closest("article").dataset.node);};
    surface.ondblclick=e=>{
      if(mode!=="move" || e.target.closest("article"))return;
      const pos=local(e),q=world(pos.x,pos.y);
      open(null,"todo",xy(q.x-W/2,q.y-H/2));
    };
    function pinch(){
      const [a,b]=pointers.values();
      return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))};
    }
    function cancel(){
      gesture=null;pointers.clear();source=null;
      if(project){toolbar();paint();}
    }
    surface.onpointerdown=e=>{
      if(e.button!==0||e.target.closest("button,select")||pointers.size>=2)return;
      const q=local(e), start=world(q.x,q.y);
      pointers.set(e.pointerId,q);
      surface.setPointerCapture(e.pointerId);
      if(pointers.size===2) {
        gesture={kind:"pinch",...pinch(),z:view.z,vx:view.x,vy:view.y};schedule();return;
      }
      const node=e.target.closest("[data-node]"), id=node?.dataset.node;
      const path=e.target.closest("[data-wire],[data-stroke]");
      const kind=mode==="erase"&&path?"erase":mode==="link"&&id?"link":mode==="pen"&&!id?"pen":mode==="move"&&id?"move":"pan";
      gesture={kind,id,path,q,start,at:positions.get(id),vx:view.x,vy:view.y};
      if(kind==="pen")gesture.line={id:uid("line"),color,xy:[start.x,start.y,start.x,start.y]};
      if(kind==="move")selected=id;
    };
    surface.onpointermove=e=>{
      const g=gesture;
      if(!g||!pointers.has(e.pointerId))return;
      const q=local(e);pointers.set(e.pointerId,q);
      if(g.kind==="pinch") {
        const c=pinch(); view.z=clamp(g.z*c.d/g.d,.08,2.5);
        view.x=c.x+(g.vx-g.x)*view.z/g.z;view.y=c.y+(g.vy-g.y)*view.z/g.z;
        return schedule();
      }
      const dx=q.x-g.q.x,dy=q.y-g.q.y;
      if(!g.moved && Math.hypot(dx,dy)<4)return;
      g.moved=true;
      if(g.kind==="pan"){view.x=g.vx+dx;view.y=g.vy+dy;}
      if(g.kind==="move"){const a=positions.get(g.id);g.at=xy(a.x+dx/view.z,a.y+dy/view.z);}
      if(g.kind==="pen"){
        const a=g.line.xy,b=world(q.x,q.y);
        if(Math.hypot(b.x-a.at(-2),b.y-a.at(-1))*view.z>=2)a.push(b.x,b.y);
      }
      schedule();
    };
    surface.onpointerup=e=>{
      const g=gesture;
      if(!pointers.delete(e.pointerId)||!g)return;
      gesture=null;pointers.clear();
      if(g.kind==="move") {
        if(!g.moved)return open(g.id);
        const old=positions.get(g.id);
        const update=(p,point)=>({...p,tasks:p.tasks.map(a=>a.id===g.id?{...a,point}:a)});
        commit(update(materialize(project),g.at),p=>update(p,old));
      }else if(g.kind==="link"){
        const to=document.elementFromPoint(e.clientX,e.clientY)?.closest("[data-node]")?.dataset.node;
        if(!to)return;
        const from=g.moved?g.id:source;
        source=from?null:to;
        if(from)toggleLink(from,to);
        toolbar();paint();
      }else if(g.kind==="pen"||g.kind==="erase"&&!g.moved){
        const {wire,stroke}=g.path?.dataset||{};
        const key=wire!=null?"links":"strokes",old=project[key]||[];
        const next=g.kind==="pen"?[...old,g.line]:old.filter((s,i)=>i!==Number(wire??stroke));
        commit({[key]:next},p=>({...p,[key]:old}));
      }else schedule();
    };
    surface.onpointercancel=cancel;
    window.addEventListener("blur",()=>{if(gesture)cancel();});
    window.addEventListener("keydown",e=>{
      if(!project || !document.querySelector("#modalBackdrop").classList.contains("hidden")||e.target.closest("input,textarea,select"))return;
      if(e.key==="Escape"&&(gesture||mode!=="move")){mode="move";cancel();e.stopImmediatePropagation();}
      if(e.ctrlKey&&e.key==="z"&&!gesture){e.preventDefault();undo();}
    },true);
    new ResizeObserver(schedule).observe(surface);
    return {render,add, resetHistory:()=>{history.length=0;},get busy(){return !!gesture;},
      setPoint:q=>{editingPoint=q;}};
  }
  window.FlowStudio={attach};
})();
