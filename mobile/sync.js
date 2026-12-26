/* Optional device sync. Only encrypted workspace snapshots and file bodies leave the device. */
((root)=>{
  "use strict";
  const same=(a,b)=>a===b||JSON.stringify(a)===JSON.stringify(b);
  const index=(items,key)=>new Map((items||[]).map(item=>[key(item),item]));
  const byId=item=>item.id;
  const edge=l=>JSON.stringify([l.from,l.to]);
  const file=f=>JSON.stringify([f.id,f.name,f.type]);
  function merge(base,local,remote,uid,copyLabel) {
    let conflicts=0;
    // A deletion only wins over an unchanged record. Concurrent edits survive.
    function list(before=[],left=[],right=[],combine,key=byId){
      const b=index(before,key),l=index(left,key),r=index(right,key);
      const orderChanged=!same([...l.keys()].filter(k=>b.has(k)),[...b.keys()].filter(k=>l.has(k)));
      const keys=new Set(orderChanged?[...l.keys(),...r.keys()]:[...r.keys(),...l.keys()]);
      const out=[];
      for(const k of keys){
        const prev=b.get(k),a=l.get(k),c=r.get(k);
        if(same(a,c)||same(c,prev)){if(a)out.push(a);}
        else if(same(a,prev)){if(c)out.push(c);}
        else if(!a||!c)out.push(a||c);
        else if(combine)out.push(...combine(prev||{},a,c));
        else out.push(a);
      }
      return out;
    }
    function fields(old,a,b,skip) {
      const row={...a};
      let collision=false;
      for(const name of new Set([...Object.keys(a),...Object.keys(b)])){
        if(skip.includes(name)||["__proto__","prototype","constructor"].includes(name))continue;
        if(same(a[name],old[name])){
          if(name in b)row[name]=b[name];else delete row[name];
        } else if(!same(b[name],old[name])&&!same(a[name],b[name])) {
          if(name==="point")row.point=b.point;
          else collision=true;
        }
      }
      return {row,collision};
    }
    function task(old,a,b){
      const result=fields(old,a,b,["checklist","attachments"]);
      result.row.checklist=list(old.checklist,a.checklist,b.checklist,(o,l,r)=>{
        const change=fields(o,l,r,[]);
        if(change.collision)result.collision=true;
        return [change.row];
      });
      if(a.attachments||b.attachments)result.row.attachments=list(old.attachments,a.attachments,b.attachments,null,file);
      if(!result.collision)return [result.row];
      conflicts++;
      return [b,{...a,id:uid("task"),title:(copyLabel+a.title).slice(0,120),point:a.point?{x:a.point.x,y:Math.min(1e6,a.point.y+150)}:undefined}];
    }
    function page(old,a,b) {
      const result=fields(old,a,b,[]);
      if(!result.collision)return [result.row];
      conflicts++;
      return [b,{...a,id:uid("page"),title:(copyLabel+a.title).slice(0,120)}];
    }
    const projects=list(base,local,remote,(old,a,b)=>{
      const {row,collision}=fields(old,a,b,["tasks","links","strokes","pages"]);
      if(collision){
        conflicts++;
        return [b,{...a,id:uid("project"),name:(copyLabel+a.name).slice(0,80)}];
      }
      row.tasks=list(old.tasks,a.tasks,b.tasks,task);
      if(a.pages||b.pages)row.pages=list(old.pages,a.pages,b.pages,page);
      if(a.links||b.links)row.links=list(old.links,a.links,b.links,null,edge);
      if(a.strokes||b.strokes)row.strokes=list(old.strokes,a.strokes,b.strokes);
      return [row];
    });
    return {projects,conflicts};
  }
  const utf8=new TextEncoder();
  async function derive(phrase,repo) {
    const secret=await crypto.subtle.importKey("raw",utf8.encode(phrase),"PBKDF2",false,["deriveKey"]);
    return crypto.subtle.deriveKey({name:"PBKDF2",salt:utf8.encode("FlowSync/v1/"+repo.toLowerCase()),iterations:600000,hash:"SHA-256"},
      secret,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
  }
  function fail(code){throw new Error(code);}
  async function seal(key,path,bytes){
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const data=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:utf8.encode(path)},key,bytes);
    return new Blob([iv,data]);
  }
  async function unseal(key,path,blob){
    const iv=await blob.slice(0,12).arrayBuffer();
    try{return await crypto.subtle.decrypt({name:"AES-GCM",iv,additionalData:utf8.encode(path)},key,await blob.slice(12).arrayBuffer());}
    catch{fail("decrypt");}
  }
  async function base64(blob){
    return new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>resolve(reader.result.split(",")[1]);
      reader.onerror=()=>reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }
  let db;
  async function device(value) {
    if(!db)db=await new Promise((resolve,reject)=>{
      const req=indexedDB.open("flow.sync",1);
      req.onupgradeneeded=()=>req.result.createObjectStore("device");
      req.onerror=()=>reject(req.error);req.onsuccess=()=>resolve(req.result);
    });
    return new Promise((resolve,reject)=>{
      const tx=db.transaction("device",value===undefined?"readonly":"readwrite"),store=tx.objectStore("device");
      const req=value===undefined?store.get("pair"):value===null?store.delete("pair"):store.put(value,"pair");
      tx.oncomplete=()=>resolve(req.result);
      tx.onabort=()=>reject(tx.error);
    });
  }
  const path="flow-v1.bin";
  function github(config,signal) {
    const {repo,token,key}=config;
    if(!/^[a-z0-9-]+\/[a-z0-9_][a-z0-9._-]*$/i.test(repo)||!/^github_pat_[A-Za-z0-9_]+$/.test(token))fail("access");
    const api="https://api.github.com/repos/"+repo;
    async function request(url,body,raw=false){
      const response=await fetch(api+url,{method:body?"PUT":"GET",redirect:"error",cache:"no-store",credentials:"omit",referrerPolicy:"no-referrer",
        signal:AbortSignal.any([signal,AbortSignal.timeout(90000)]),
        headers:{Authorization:"Bearer "+token,Accept:raw?"application/vnd.github.raw+json":"application/vnd.github+json",
          ...(body?{"Content-Type":"application/json"}:{})},body:body?JSON.stringify(body):undefined});
      if(!body&&url&&response.status===404)return null;
      if(response.status===409||response.status===422)fail("race");
      if([401,403,404].includes(response.status))fail("access");
      if(!response.ok)fail("network");
      return raw?response.blob():response.json();
    }
    async function check(){
      const info=await request("");
      if(info.private!==true || info.full_name.toLowerCase()!==repo.toLowerCase() || (config.id && config.id!==info.id))fail("private");
      config.id=info.id;
      return info;
    }
    async function put(name,bytes,sha){
      const content=await base64(await seal(key,name,bytes));
      await check();
      return (await request("/contents/"+name,{message:"Sync Flow",content,sha})).content.sha;
    }
    async function read(name,meta,limit) {
      if(!meta || !/^[a-f0-9]{40,64}$/.test(meta.sha) || meta.size>limit+28)fail("invalid");
      const blob=meta.encoding==="base64"&&meta.content?
        new Blob([Uint8Array.from(atob(meta.content),v=>v.charCodeAt(0))]):
        await request("/git/blobs/"+meta.sha,null,true);
      if(!blob || blob.size!==meta.size)fail("invalid");
      return unseal(key,name,blob);
    }
    let etag;
    const get=async name=>{
      if(name!==path)return request("/contents/"+name);
      const response=await fetch(api+"/contents/"+path,{cache:"no-store",redirect:"error",credentials:"omit",referrerPolicy:"no-referrer",
        signal:AbortSignal.any([signal,AbortSignal.timeout(30000)]),headers:{Authorization:"Bearer "+token,
        ...(config.etag?{"If-None-Match":config.etag}:{})}});
      if(response.status===304)return {sha:config.sha};
      if(response.status===404)return null;
      if(!response.ok)fail("access");
      etag=response.headers.get("etag");
      return response.json();
    };
    return {check,put,get,read,get etag(){return etag;}};
  }
  async function transfer(api,projects,remote,base) {
    const files=FlowAttachments.references({projects});
    if(!files.size)return;
    const known=FlowAttachments.references({projects:remote});
    const old=FlowAttachments.references({projects:base});
    for(const [id,item] of files){
      if(known.has(id)&&old.has(id))continue;
      const name="files/"+id+".bin";
      let local;
      try{local=await FlowAttachments.get(item);}catch{}
      if(local&&known.has(id))continue;
      const meta=await api.get(name);
      if(meta){
        const blob=new Blob([await api.read(name,meta,item.size)],{type:item.type});
        if(blob.size!==item.size||(await FlowAttachments.describe(blob,item.name)).id!==id)fail("invalid");
        if(!local)await FlowAttachments.put(new Map([[id,blob]]));
      }else if(local)await api.put(name,await local.arrayBuffer());
      else fail("invalid");
    }
  }
  async function pack(projects){
    const stream=new Blob([JSON.stringify({version:1,projects})]).stream().pipeThrough(new CompressionStream("gzip"));
    return new Response(stream).arrayBuffer();
  }
  async function unpack(data,uid){
    const reader=new Blob([data]).stream().pipeThrough(new DecompressionStream("gzip")).getReader();
    const parts=[];let total=0;
    while(true){
      const {done,value}=await reader.read();
      if(done)break;
      total+=value.length;
      if(total>24*1024*1024){await reader.cancel();fail("invalid");}
      parts.push(value);
    }
    return FlowDataModel.normalizeState(JSON.parse(await new Blob(parts).text()),uid).projects;
  }
  function attach({t,read,blocked,apply,uid}) {
    const $=id=>document.getElementById(id);
    let config, timer, running, controller, applying=false, pending=false, stage="off", detail="", warning=false;
    const messages={off:"Désactivée",busy:"Synchronisation…",ok:"À jour",local:"En attente",offline:"Hors ligne",error:"À vérifier"};
    const reasons={
      private:"Utilise un dépôt privé dédié à Flow.",
      access:"Vérifie le dépôt et les droits du jeton GitHub.",
      decrypt:"Phrase incorrecte ou données illisibles. Aucun remplacement.",
      race:"Autre appareil actif. Nouvelle tentative automatique.",
      invalid:"Données distantes incomplètes. Copie locale conservée.",
      network:"Connexion impossible. Nouvelle tentative automatique.",
      store:"Stockage indisponible. Vérifie l’espace libre.",
      conflict:"Modifications simultanées. Les deux versions sont conservées.",
      missing:"Sauvegarde distante introuvable. Vérifie ton dépôt."
    };
    function render() {
      const label=t(messages[stage]);
      $("syncStatus").textContent=label;
      $("syncDetail").textContent=t(reasons[detail]||(warning?reasons.conflict:""));
      $("localLabel").textContent=config?t("Synchronisation")+" · "+label:t("Données stockées uniquement sur cet appareil");
      $("pair").hidden=!!config;$("linked").hidden=!config;
      $("repoLabel").textContent=config?.repo||"";
      direct.render();
      $("syncNow").disabled=$("pair").querySelector("button").disabled=stage==="busy";
    }
    function show(value,reason=""){stage=value;detail=reason;render();}
    function schedule(ms){
      clearTimeout(timer);
      if(config && !document.hidden)timer=setTimeout(()=>run(),ms);
    }
    const channel=typeof BroadcastChannel==="function"?new BroadcastChannel("flow.link"):null;
    const direct=FlowDirect.attach({t,read,blocked,apply,uid,device,merge,same,pack,unpack,
      cloud:()=>!!config||!!running,notify:()=>channel?.postMessage("direct")});
    if(channel)channel.onmessage=()=>{
      direct.reset();
      controller?.abort();
      clearTimeout(timer);
      config=null;pending=warning=false;show("off");
      start();
    };
    function dirty(){
      if(direct.enabled)return direct.dirty();
      if(!config||applying)return;
      pending=true;show(navigator.onLine?"local":"offline");schedule(1200);
    }
    async function exchange(pair,signal,first){
      const api=github(pair,signal);
      await api.check();
      const meta=await api.get(path);
      if(!meta&&pair.sha)fail("missing");
      if(!first && !pending && pair.sha===meta?.sha){if(api.etag)pair.etag=api.etag;return;}
      const remote=!meta?[]:meta.sha===pair.sha?pair.base:await unpack(await api.read(path,meta,24*1024*1024),uid);
      const original=read().projects;
      const merged=merge(pair.base,original,remote,uid,t("Copie · "));
      const projects=FlowDataModel.normalizeState({projects:merged.projects},uid).projects;
      if(first&&!confirm(t("Relier tous les projets et fichiers à {repo} ? Les suppressions seront aussi synchronisées.",{repo:pair.repo})))fail("cancel");
      if(blocked())fail("defer");
      await transfer(api,projects,remote,pair.base);
      signal.throwIfAborted();
      if(original!==read().projects||blocked())fail("defer");
      let sha=meta?.sha;
      if(!meta||!same(projects,remote))sha=await api.put(path,await pack(projects),sha);
      signal.throwIfAborted();
      if(original!==read().projects||blocked())fail("defer");
      if(!same(projects,original)){
        applying=true;
        try{if(!apply(projects))fail("store");}finally{applying=false;}
      }
      if(merged.conflicts)warning=true;
      const next={...pair,sha,base:projects,etag:sha===meta?.sha?(api.etag||pair.etag):null};
      try{await device(next);}catch{fail("store");}
      signal.throwIfAborted();
      config=next;pending=read().projects!==original && !same(projects,read().projects);
      if(first){$("pair").reset();channel?.postMessage("paired");}
    }
    async function run(initial){
      if(running||(!config&&!initial))return;
      if(!navigator.onLine){show("offline");return;}
      if(blocked()||(!initial&&!pending&&document.hidden)){show(initial?"error":"local",initial?"store":"");schedule(5000);return;}
      clearTimeout(timer);
      controller=new AbortController();
      let delay=20000;
      show("busy");
      running=exchange(initial||config,controller.signal,!!initial);
      try{
        await running;
        show(pending?"local":"ok");if(pending)delay=2000;
      }catch(err){
        if(controller.signal.aborted||err.message==="cancel")show("off");
        else if(err.message==="defer"){pending=true;show("local");delay=2200;}
        else {
          const key=Object.hasOwn(reasons,err.message)?err.message:"network";
          show("error",key);delay=key==="race"?3500:60000;
        }
      }finally{running=null;controller=null;render();schedule(delay);}
    }
    $("pair").onsubmit=async e=>{
      e.preventDefault();if(direct.enabled||config||running||stage==="busy")return;
      const repo=$("repo").value.trim();
      show("busy");
      try{await run({repo,token:$("token").value.trim(),key:await derive($("phrase").value,repo),base:[]});}
      catch{show("error","store");}
    };
    $("unlink").onclick=async()=>{
      if(!confirm(t("Dissocier cet appareil ? Les projets resteront ici et sur GitHub.")))return;
      controller?.abort();
      try{await running;}catch{}
      try{await device(null);}catch{show("error","store");return;}
      clearTimeout(timer);config=null;warning=pending=false;show("off");channel?.postMessage("off");
    };
    $("syncNow").onclick=()=>run();
    window.addEventListener("offline",()=>{if(config)show("offline");});
    window.addEventListener("online",()=>schedule(300));
    document.addEventListener("visibilitychange",()=>{if(!document.hidden)schedule(300);else {clearTimeout(timer);if(pending)run();}});
    async function start(){
      try{
        const stored=await device();
        config=stored?.direct?null:stored;
        await direct.start(stored);
        if(config){pending=true;run();}
      }
      catch{show("error","store");}
    }
    return {render,start,dirty,get enabled(){return direct.enabled||!!config;}};
  }
  if(typeof module!=="undefined"&&module.exports)module.exports={merge};
  else root.FlowSync={attach};
})(globalThis);
