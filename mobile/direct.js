/* Direct sync for one PC and one phone. PeerJS provides rendezvous and WebRTC transport. */
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const bytes = n => crypto.getRandomValues(new Uint8Array(n));
  const encode = a => btoa(String.fromCharCode(...a)).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");
  const decode = s => Uint8Array.from(atob(s.replaceAll("-","+").replaceAll("_","/")), c=>c.charCodeAt(0));
  const importKey = raw => crypto.subtle.importKey("raw",raw,"AES-GCM",false,["encrypt","decrypt"]);
  const utf8=new TextEncoder(), text=new TextDecoder();
  const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const sizeLimit=25*1024*1024;
  const chunkSize=16000;
  const inviteLifetime=120000;
  const scripts=new Map();
  function load(file) {
    if(!scripts.has(file))scripts.set(file,new Promise((resolve,reject)=>{
      const tag=document.createElement("script");
      tag.src=file;tag.onload=resolve;
      tag.onerror=()=>{scripts.delete(file);reject(Error("load"));};
      document.head.appendChild(tag);
    }));
    return scripts.get(file);
  }
  function draw(url){
    const code=qrcode(0,"M");
    code.addData(url,"Byte");code.make();
    const canvas=$("deviceQR"),n=code.getModuleCount(),side=(n+8)*8;
    canvas.width=canvas.height=side;
    const ctx=canvas.getContext("2d",{alpha:false});
    ctx.fillStyle="#fff";ctx.fillRect(0,0,side,side);
    ctx.fillStyle="#10131a";
    for(let i=0;i<n;i++)for(let j=0;j<n;j++)
      if(code.isDark(i,j))ctx.fillRect(32+j*8,32+i*8,8,8);
  }

  // Bind authenticated frames to this channel, their direction and their order.
  function transport(connection,host,key,receive,onFailure){
    const nonce=encode(bytes(24)), role=host?"pc":"phone";
    let context,tx=0,rx=0,header,parts=[],length=0;
    let reading=Promise.resolve(),writing=Promise.resolve(),closed=false;
    const check=()=>{if(closed||!connection.open)throw Error("closed");};
    const fail=()=>{if(!closed){closed=true;onFailure();}};
    async function sendFrame(value){
      check();
      while(connection.dataChannel.bufferedAmount>512*1024){await delay(12);check();}
      const iv=bytes(12);
      const data=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:utf8.encode(context+role+tx++)},key,value);
      check();
      const frame=new Uint8Array(data.byteLength+12);
      frame.set(iv);frame.set(new Uint8Array(data),12);
      connection.send(frame.buffer);
    }
    function send(type,body,data){
      writing=writing.then(async()=>{
        const size=data?.byteLength||0;
        if(size>sizeLimit)throw Error("size");
        await sendFrame(utf8.encode(JSON.stringify({type,body,size})));
        for(let i=0;i<size;i+=chunkSize)await sendFrame(new Uint8Array(data,i,Math.min(chunkSize,size-i)));
      });
      writing.catch(fail);
      return writing;
    }
    async function consume(frame){
      check();
      if(!context){
        if(typeof frame!=="string"||!/^[-_A-Za-z0-9]{32}$/.test(frame))throw Error("challenge");
        context="Flow/1/"+(host?nonce+frame:frame+nonce);
        if(!host)await send("hello");
        return;
      }
      if(!(frame instanceof ArrayBuffer)||frame.byteLength>chunkSize+28||frame.byteLength<29)throw Error("frame");
      const data=await crypto.subtle.decrypt({name:"AES-GCM",iv:frame.slice(0,12),
        additionalData:utf8.encode(context+(host?"phone":"pc")+rx++)},key,frame.slice(12));
      check();
      if(!header){
        header=JSON.parse(text.decode(data));
        if(!Number.isInteger(header.size)||header.size<0||header.size>sizeLimit)throw Error("length");
      }else{
        if(data.byteLength!==Math.min(chunkSize,header.size-length))throw Error("chunk");
        parts.push(data);length+=data.byteLength;
      }
      if(length===header.size){
        const {type,body}=header, blob=new Blob(parts);
        header=null;parts=[];length=0;
        await receive(type,body,blob);
      }
    }
    connection.on("open",()=>connection.send(nonce));
    connection.on("data",frame=>{reading=reading.then(()=>consume(frame)).catch(fail);});
    connection.on("close",fail);connection.on("error",fail);
    return {send,close(){closed=true;connection.close();}};
  }

  function attach({t,read,blocked,apply,uid,device,merge,same,pack,unpack,cloud,notify}){
    let config,peer,wire,invite,expires,timeout,timer,retry,heartbeat,deadline;
    let attempt=0,epoch=0,stage="",info="",applying=false,ready=false,updated=false,run;
    const mobile=!!window.FlowMobile;
    const incoming=mobile&&location.hash.startsWith("#flow=")?location.hash.slice(6):"";
    if(incoming)history.replaceState(null,"",location.pathname);
    const labels={
      joining:"Connexion…", waiting:"En attente", linked:"À jour", active:"Synchronisation…",
      failed:"À vérifier", offline:"Hors ligne", expired:"Code expiré"
    };
    const notes={
      invalid:"Ce code a expiré ou a déjà servi. Affiche un nouveau code sur le PC.",
      retry:"Ouvre Flow sur les deux appareils. La connexion reprendra automatiquement.",
      failed:"Connexion impossible. Vérifie le réseau des deux appareils et réessaie.",
      store:"Stockage indisponible. Vérifie l’espace libre.",
      conflict:"Modifications simultanées. Les deux versions sont conservées.",
      configured:"Cet appareil est déjà lié. Dissocie-le avant de scanner un autre code.",
      notSaved:"Enregistre ou ferme la fenêtre de modification pour synchroniser."
    };
    function render(){
      const paired=config&&!invite;
      $("nearby").hidden=cloud()&&!info;
      $("qrStart").hidden=!!config||cloud();
      $("showQR").hidden=mobile;
      $("scanHelp").hidden=!mobile;
      $("qrInvite").hidden=!invite;
      $("deviceQR").hidden=!expires;
      $("qrInvite").querySelector("p").hidden=!config?.host;
      $("directActions").hidden=!paired;
      $("manualSync").hidden=!!config||cloud();
      $("directInfo").textContent=config?.host?t("Téléphone associé. Ouvre Flow sur les deux appareils pour synchroniser."):t("PC associé. Ouvre Flow sur les deux appareils pour synchroniser.");
      $("directMessage").textContent=info?t(notes[info]):"";
      $("retryQR").disabled=ready||stage==="joining";
      if(stage&&!cloud()){
        $("syncStatus").textContent=t(labels[stage]);
        $("localLabel").textContent=t("Synchronisation")+" · "+t(labels[stage]);
      }
    }
    function show(s,n=""){stage=s;info=n;render();}
    function reveal(){
      $("settingsPanel").classList.remove("hidden");
      $("settingsPanel").querySelector(".sync-settings").open=true;
      $("settingsPanel").scrollTop=0;
    }
    function hideCode(){
      clearInterval(timeout);expires=0;
      $("deviceQR").width=1;$("qrInvite").hidden=true;
    }
    function stop(){
      epoch++;clearTimeout(retry);clearTimeout(timer);clearTimeout(deadline);clearInterval(heartbeat);
      ready=false;run=null;
      const old=peer;peer=null;
      wire?.close();wire=null;old?.destroy();
    }
    function reset(){
      stop();hideCode();config=null;invite=false;info=stage="";attempt=0;
      $("syncStatus").textContent=t("Désactivée");
      $("localLabel").textContent=t("Données stockées uniquement sur cet appareil");
      render();
    }
    function expire(){reset();show("expired","invalid");}
    function later(){
      stop();
      if(!config)return;
      if(invite&&Date.now()>=invite.until)return expire();
      const ms=invite?2200:Math.min(30000,1200*2**Math.min(5,attempt++));
      show(navigator.onLine?"waiting":"offline",invite?"failed":"retry");
      if(navigator.onLine&&(!mobile||!document.hidden))retry=setTimeout(connect,ms);
    }
    function dirty(){
      if(applying||!config)return;
      updated=true;
      if(!ready)return;
      show("active");
      clearTimeout(timer);
      const current=epoch;
      timer=setTimeout(()=>run?.().catch(()=>{if(current===epoch)later();}),450);
    }
    function tick(){
      if(!invite)return;
      const seconds=Math.ceil((invite.until-Date.now())/1000);
      if(seconds<=0){expire();return;}
      $("qrTime").textContent=t("Expire dans {seconds} s",{seconds});
    }
    function begin(record,code){
      config=record;invite=code;attempt=0;
      if(invite){
        timeout=setInterval(tick,500);tick();
        if(!config)return;
      }
      connect();
    }
    async function connect(){
      stop();
      if(!config)return;
      if(!navigator.onLine){show("offline","retry");return;}
      show("joining");
      const id=epoch, host=config.host;
      const fail=()=>{if(epoch===id)later();};
      try{
        await load("peer.min.js");
        if(epoch!==id)return;
        const name="flow-"+config.id;
        peer=new Peer(host?name:"flow-"+crypto.randomUUID(),{secure:true,debug:0});
        deadline=setTimeout(fail,18000);
        peer.on("error",err=>{if(err.type!=="peer-unavailable"||!host)fail();});
        peer.on("close",fail);
        peer.on("disconnected",()=>{if(!ready)fail();});
        peer.on("connection",c=>{
          if(id!==epoch||!host||wire||c.serialization!=="raw"){c.close();return;}
          accept(c,host,id,fail);
        });
        peer.on("open",()=>{
          if(id!==epoch)return;
          if(!host){accept(peer.connect(name,{serialization:"raw",reliable:true}),false,id,fail);return;}
          clearTimeout(deadline);
          if(invite){
            expires=invite.until;draw(invite.url);
            $("settingsPanel").scrollTop=0;
            $("manualSync").open=false;
          }
          show("waiting",invite?"":"retry");
        });
      }catch{fail();}
    }

    function accept(c,host,id,fail){
      let phase=host?"hello":"welcome", nextKey,round,last=Date.now(),conflict=false;
      const active=()=>{if(id!==epoch||!config)throw Error("cancel");};
      const refs=projects=>FlowAttachments.references({projects});
      const send=(...args)=>{active();return wire.send(...args);};
      const valid=()=>id===epoch&&!blocked()&&read().projects===round.local;
      async function persist(record){
        active();
        try{await device(record);}
        catch{reset();show("failed","store");throw Error("store");}
        active();config=record;
      }
      function start(){
        active();clearTimeout(deadline);hideCode();
        const first=!!invite;
        invite=false;attempt=0;ready=true;updated=false;
        phase="idle";show("active");
        if(first)notify();
        heartbeat=setInterval(()=>{
          if(id!==epoch)return;
          if(Date.now()-last>60000){fail();return;}
          send("ping").catch(fail);
        },15000);
        run=async()=>{
          if(epoch!==id||!ready||phase!=="idle")return;
          if(blocked()){dirty();show("waiting","notSaved");return;}
          updated=false;
          if(!host){await send("changed");return;}
          show("active");phase="proposal";
          round={local:read().projects};
          await send("snapshot",null,await pack(round.local));
        };
        if(host)run().catch(fail);
      }
      function end(again=false){
        phase="idle";round=null;
        show("linked",conflict?"conflict":"");
        if(updated||again)dirty();
      }
      function save(){
        active();
        if(!valid())return false;
        if(!same(round.local,round.result)){
          applying=true;
          try{if(!apply(round.result))throw Error("store");}finally{applying=false;}
        }
        return true;
      }
      async function sendFiles(mine,theirs){
        const known=refs(theirs);
        for(const [key,item] of refs(mine)){
          if(known.has(key)||!round.files.has(key))continue;
          const file=await FlowAttachments.get(item);
          await send("file",key,await file.arrayBuffer());
        }
      }
      async function receive(type,body,blob){
        active();last=Date.now();
        if(!ready){
          if(type!==phase||invite&&Date.now()>=invite.until)throw Error("pairing");
          if(type==="hello"){
            const secret=invite?bytes(32):null;
            nextKey=secret?await importKey(secret):config.key;
            phase="accepted";await send("welcome",secret?encode(secret):null);return;
          }
          if(type==="welcome"){
            if(!!invite!==!!body)throw Error("pairing");
            if(invite)await persist({...config,key:await importKey(decode(body))});
            phase="ready";await send("accepted");return;
          }
          if(type==="accepted"){
            if(invite)await persist({...config,key:nextKey});
            await send("ready");start();return;
          }
          if(type==="ready"){start();return;}
          throw Error("role");
        }
        if(type==="ping"){await send("pong");return;}
        if(type==="pong")return;
        if(type==="changed"&&host){dirty();return;}
        if(type==="busy"&&host){phase="idle";round=null;show("waiting","retry");return;}
        if(type==="retry"){end(true);return;}
        if(type==="file"&&round?.files){
          const item=round.files.get(body);
          if(!item||item.size!==blob.size||(await FlowAttachments.describe(blob.slice(0,blob.size,item.type),item.name)).id!==body)throw Error("file");
          active();await FlowAttachments.put(new Map([[body,blob]]));return;
        }
        if(type==="snapshot"&&!host&&phase==="idle"){
          if(blocked()){await send("busy");dirty();show("waiting","notSaved");return;}
          phase="receiving";show("active");
          const remote=await unpack(await blob.arrayBuffer(),uid);
          round={local:read().projects};
          const result=merge(config.base,round.local,remote,uid,t("Copie · "));
          conflict ||= result.conflicts>0;
          round.result=FlowDataModel.normalizeState({projects:result.projects},uid).projects;
          round.files=refs(round.result);
          await send("proposal",conflict,await pack(round.result));
          await sendFiles(round.local,remote);
          await send("uploaded");return;
        }
        if(type==="proposal"&&host&&phase==="proposal"){
          phase="upload";conflict ||= !!body;
          round.result=await unpack(await blob.arrayBuffer(),uid);
          round.files=refs(round.result);return;
        }
        if(type==="uploaded"&&host&&phase==="upload"){
          // The phone needs any PC files absent from its original snapshot.
          phase="commit";await send("request");return;
        }
        if(type==="request"&&!host&&phase==="receiving"){
          const have=refs(round.local);
          const missing=Array.from(round.files.keys()).filter(k=>!have.has(k));
          await send("need",null,utf8.encode(JSON.stringify(missing)).buffer);return;
        }
        if(type==="need"&&host&&phase==="commit"){
          const mine=refs(round.local);
          for(const key of new Set(JSON.parse(await blob.text()))){
            if(!mine.has(key)||!round.files.has(key))throw Error("unknown");
            const file=await FlowAttachments.get(mine.get(key));
            await send("file",key,await file.arrayBuffer());
          }
          await send("prepared");return;
        }
        if(type==="prepared"&&!host&&phase==="receiving"){
          if(!valid()){await send("retry");end(true);return;}
          phase="confirm";await send("commit");return;
        }
        if(type==="commit"&&host&&phase==="commit"){
          if(!save()){await send("retry");end(true);return;}
          await send("committed");end();return;
        }
        if(type==="committed"&&!host&&phase==="confirm"){
          if(!save()){end(true);return;}
          await persist({...config,base:round.result});end();return;
        }
        throw Error("order");
      }
      clearTimeout(deadline);deadline=setTimeout(fail,20000);
      wire=transport(c,host,config.key,receive,fail);
    }

    $("showQR").onclick=async()=>{
      if(config||cloud()||blocked())return;
      $("showQR").disabled=true;
      try{
        await load("qrcode.js");
        const id=crypto.randomUUID(),secret=bytes(32),key=await importKey(secret);
        if(config||cloud())return;
        const until=Date.now()+inviteLifetime;
        const url="https://nitarii.github.io/Flow/connect/#flow="+id+"."+encode(secret)+"."+until;
        begin({direct:true,id,host:true,key},{until,url});
      }catch{show("failed","failed");}
      finally{$("showQR").disabled=false;}
    };
    $("cancelQR").onclick=reset;
    $("retryQR").onclick=()=>connect();
    $("forgetQR").onclick=async()=>{
      if(!confirm(t("Dissocier cet appareil et conserver les projets locaux ?")))return;
      reset();await device(null);notify();
    };
    const closeInvite=()=>{if(config?.host&&invite)reset();};
    const settings=$("settingsPanel");
    new MutationObserver(()=>{if(settings.classList.contains("hidden"))closeInvite();})
      .observe(settings,{attributes:true,attributeFilter:["class"]});
    settings.querySelector(".sync-settings").addEventListener("toggle",e=>{if(!e.target.open)closeInvite();});
    window.addEventListener("online",()=>{if(config&&!ready)connect();});
    window.addEventListener("offline",()=>{if(config)later();});
    window.addEventListener("pagehide",stop);
    window.addEventListener("pageshow",e=>{if(e.persisted&&config)connect();});
    document.addEventListener("visibilitychange",()=>{
      if(!config||document.hidden||invite)return;
      if(!ready)connect();else if(updated)dirty();
    });
    let launched=false;
    async function start(stored){
      const scan=!launched&&incoming;launched=true;
      if(stored?.direct)begin(stored,null);
      if(!scan){render();return;}
      reveal();
      if(stored){info="configured";render();return;}
      const match=/^([a-f0-9-]{36})\.([a-zA-Z0-9_-]{43})\.(\d{13})$/.exec(scan);
      const until=Number(match?.[3]);
      if(!match||until<=Date.now()||until>Date.now()+inviteLifetime+30000){expire();return;}
      if(read().projects.length&&!confirm(t("Fusionner tous les projets et fichiers de ce téléphone avec le PC qui affiche ce code ?")))return;
      begin({direct:true,id:match[1],key:await importKey(decode(match[2])),host:false,base:[]},{until});
    }
    return {start,render,dirty,reset,get enabled(){return !!config;}};
  }
  window.FlowDirect={attach};
})();
