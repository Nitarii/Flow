const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const model = require("../mobile/data.js");
const work = require("../mobile/workspace.js");
const pages = require("../mobile/pages.js");
const plan = require("../mobile/planner.js");
const actions = require("../mobile/productivity.js");
const imports = require("../mobile/imports.js");
const {merge} = require("../mobile/sync.js");
const {english} = require("../mobile/i18n.js");
const directory = path.resolve(__dirname,"../mobile");
const read = file=>fs.readFileSync(path.join(directory,file),"utf8");
const escape = text=>text.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
let counter = 0;
const id = kind => kind+"-"+(++counter);
const normalize = project=>model.normalizeState({version:1,projects:[project]},id).projects[0];
const fixture = ()=>normalize({id:"one",name:"Flow",tasks:[
  {id:"a",title:"Départ",status:"progress",checklist:[{id:"c",text:"Billets",done:true},{id:"d",text:"Clés",done:false}]},
  {id:"b",title:"Arrivée"}],links:[{from:"a",to:"b"}]});

test("v1 backups keep attachments, canvas, references and unknown desktop metadata",()=>{
  const attachment = {id:"a".repeat(64),type:"image/png",size:268,name:"photo.png"};
  const source = fixture();
  source.tasks[0].attachments = [attachment];
  source.tasks[0].point = {x:-4,y:72};
  source.extra = {flag:true};
  source.strokes = [{id:"s",color:"#cc00cf",xy:[1,2,3,4]}];
  assert.deepEqual(normalize(JSON.parse(JSON.stringify(source))),source);
  assert.deepEqual(model.normalizePrefs({theme:"peaceful-dark"}),{baseTheme:"peaceful",tone:"dark",language:"auto",visualEffects:true});
});

test("reject invalid dates, fields, rules, revisions and duplicate identifiers",()=>{
  for (const project of [
    {tasks:[{fields:[null]}]}, {tasks:[{checklist:[{dueDate:"2023-02-29"}]}]},
    {tasks:[{startDate:"2025-02-31"}]}, {rules:[{when:"progress",days:-5}]},
    {pages:[{title:"Doc",body:"",revisions:[{title:"a",body:123}]}]},
    {tasks:[{id:"t"},{id:"t"}]}, {tasks:[{mirrorTo:"invalid"}]}
  ]) assert.throws(()=>normalize(project));
});

test("checklist completion restores the original stage and partial checklist",()=>{
  const original = fixture().tasks[0];
  const checked = work.toggle(original);
  assert.equal(checked.status,"done");
  assert.ok(checked.checklist.every(task=>task.done));
  assert.deepEqual(work.toggle(checked),original);
  assert.equal(original.checklist[1].done,false);
  assert.deepEqual(work.lines(" - Chocolat\r\n2. Pain\n• Lait\n\n- [ ] Eau "),["Chocolat","Pain","Lait","Eau"]);
});

test("search includes accented terms, labels, fields and subtask owners",()=>{
  const task = {...fixture().tasks[0],fields:[{name:"Budget",value:"1 250 euros"}],tags:["Équipe"]};
  task.checklist[0].owner = "Émilie";
  for (const word of ["DEPART","equipe","cles","emilie","budget","250"]) assert.ok(work.matches(task,work.fold(word)));
  assert.equal(work.matches(task,"inconnu"),false);
});

test("Markdown never interprets embedded markup as HTML",()=>{
  const html = pages.markdown("# Plan\n- [x] **fait**\n`test` <svg onload=alert(1)> [x](javascript:alert(1)) https://example.org/a?x=1&y=2",escape);
  assert.match(html,/<h2>Plan<\/h2>/);
  assert.match(html,/data-line="1" checked/);
  assert.match(html,/<strong>fait<\/strong>/);
  assert.match(html,/<code>test<\/code>/);
  assert.doesNotMatch(html,/<svg|href="javascript/);
  assert.match(html,/href="https:\/\/example.org\/a\?x=1&amp;y=2"/);
});

test("wiki links are scoped and code blocks stay literal",()=>{
  const text = "[[Plan]] [[Unknown]] [Web](https://example.org)\n```html\n<img src=x> [[Plan]]\n```";
  const html = pages.markdown(text,escape,title=>title==="Plan"?0:undefined);
  assert.equal(html.match(/data-jump=/g).length,1);
  assert.match(html,/\[\[Unknown\]\]/);
  assert.match(html,/<a href="https:\/\/example.org".*>Web<\/a>/);
  assert.match(html,/<pre><code>&lt;img src=x&gt; \[\[Plan\]\]/);
});

test("merge independent edits and preserve both versions of a page on conflict",()=>{
  const base = [{...fixture(),pages:[{id:"p",title:"Original",body:"Text"}]}];
  const local = structuredClone(base);
  const remote = structuredClone(base);
  local[0].pages[0].body = "Local";
  remote[0].tasks[0].tags = ["Remote"];
  const first = merge(base,local,remote,id,"Copy ");
  assert.equal(first.conflicts,0);
  assert.equal(first.projects[0].pages[0].body,"Local");
  assert.deepEqual(first.projects[0].tasks[0].tags,["Remote"]);
  remote[0].pages[0].body = "Remote";
  const second = merge(base,local,remote,id,"Copy ");
  assert.equal(second.conflicts,1);
  assert.equal(second.projects.length,1);
  assert.deepEqual(second.projects[0].pages.map(p=>p.body),["Remote","Local"]);
  assert.notEqual(second.projects[0].pages[0].id,second.projects[0].pages[1].id);
});

test("calendar calculations handle leap years, cross-year repeats and Monday-based weeks",()=>{
  assert.equal(actions.advance("2024-01-31","monthly"),"2024-02-29");
  assert.equal(actions.advance("2024-12-29","weekly"),"2025-01-05");
  assert.equal(actions.advance("2025-02-28","daily"),"2025-03-01");
  assert.equal(actions.advance("9999-12-31","daily"),"");
  assert.deepEqual(plan.monthRange("2024-02-11"),{first:"2024-02-01",last:"2024-02-29",days:29,padding:3});
  assert.deepEqual(plan.range({dueDate:"2026-05-01"}),{start:"2026-05-01",end:"2026-05-01"});
});

test("rules and completion-generated tasks are idempotent and preserve source data",()=>{
  const original = fixture();
  original.rules = [{when:"done",priority:"high",days:0,tag:"A"}];
  const task = original.tasks[0];
  task.repeat = "weekly";
  task.startDate = "2024-01-20";
  task.checklist[1].dueDate = "2024-01-26";
  const apply = (source,task) => actions.automate(source,{...source,tasks:[task,...source.tasks.slice(1)]},"2024-01-27",id,
    (project,extra)=>({...project,tasks:[...project.tasks,...extra]}));
  const next = apply(original,work.toggle(task));
  const [done,b,future] = next.tasks;
  assert.equal(done.dueDate,"2024-01-27");
  assert.equal(done.priority,"high");
  assert.equal(done.nextOccurrenceId,future.id);
  assert.equal(future.startDate,"2024-01-27");
  assert.equal(future.dueDate,"2024-02-03");
  assert.equal(future.checklist[1].dueDate,"2024-02-02");
  assert.equal(future.checklist[0].done,false);
  assert.equal(b,original.tasks[1]);
  assert.equal(task.nextOccurrenceId,undefined);
  const reopened = apply(next,work.toggle(done));
  const again = apply(reopened,work.toggle(reopened.tasks[0]));
  assert.equal(again.tasks.length,3);
  assert.deepEqual(again.tasks[0].tags,["A"]);
});

test("template copies get distinct IDs, links and blank history without stale mirrors",()=>{
  const original = fixture();
  original.tasks[0] = {...work.toggle(original.tasks[0]),mirrorTo:["x"],dueDate:"2024-06-05"};
  original.pages = [{title:"Example",body:"Text",id:"p",revisions:[{title:"Old",body:"Text"}]}];
  const copy = actions.fromTemplate(original,"Second",id);
  assert.notEqual(copy.id,original.id);
  assert.notEqual(copy.pages[0].id,"p");
  assert.equal(copy.pages[0].revisions,undefined);
  assert.equal(copy.tasks[0].mirrorTo,undefined);
  assert.equal(copy.tasks[0].dueDate,"");
  assert.equal(copy.tasks[0].status,"todo");
  assert.ok(copy.tasks[0].checklist.every(c=>!c.done));
  assert.deepEqual(copy.links,[{from:copy.tasks[0].id,to:copy.tasks[1].id}]);
});

test("Trello imports live cards, list names, custom values and checklist assignments",()=>{
  const p = normalize(imports.trello({name:"Board",lists:[{id:"l",name:"En cours"}],
    members:[{id:"m",fullName:"Anna"}],cards:[{id:"b",closed:true},{id:"a",name:"Test",idList:"l",
      labels:[{name:"QA"}],idMembers:["m"],customFieldItems:[{idCustomField:"a",idValue:"1"},{idCustomField:"b",value:{number:"42"}}]}],
    customFields:[{id:"a",name:"Type",options:[{id:"1",value:{text:"Dev"}}]},{id:"b",name:"Budget"}],
    checklists:[{idCard:"a",checkItems:[{name:"Sub",idMember:"m",state:"complete",due:"2025-01-01T04:00:00Z"}]}]},id));
  assert.equal(p.tasks.length,1);
  assert.equal(p.tasks[0].status,"progress");
  assert.deepEqual(p.tasks[0].tags,["En cours","QA"]);
  assert.equal(p.tasks[0].checklist[0].owner,"Anna");
  assert.equal(p.tasks[0].checklist[0].dueDate,"2025-01-01");
  assert.deepEqual(p.tasks[0].fields,[{name:"Type",value:"Dev"},{name:"Budget",value:"42"}]);
});

test("Notion Markdown and databases retain quoted cells, multiline descriptions and extra columns",async()=>{
  const docs = await imports.markdown([{name:"Example.md",text:async()=>"\uFEFF# Title\r\n\r\nBody"}],id,k=>k);
  assert.equal(docs.pages[0].title,"Title");
  assert.equal(docs.pages[0].body,"Body");
  const raw = '\uFEFFName,Status,Due date,Description,Cost\r\n"Paris, ""été""",Done,2025-05-05,"A\nB",1200\r\n';
  const p = normalize(imports.database(raw,"Travel "+"a".repeat(32)+".csv",id,k=>k));
  assert.equal(p.name,"Travel");
  assert.equal(p.tasks[0].title,'Paris, "été"');
  assert.equal(p.tasks[0].description,"A\nB");
  assert.equal(p.tasks[0].dueDate,"2025-05-05");
  assert.deepEqual(p.tasks[0].fields,[{name:"Cost",value:"1200"}]);
  for (const malformed of ['a,b\n"unclosed','a,b\n1,2,3']) assert.throws(()=>imports.database(malformed,"a.csv",id,k=>k));
});

test("CSV output neutralizes formulas and totals ignore mixed units and ambiguous text",()=>{
  assert.equal(plan.csv([[" =BAD()","x\"y"],["-1","first\nsecond"]]),'\uFEFF"\' =BAD()","x""y"\r\n"\'-1","first\nsecond"');
  assert.deepEqual(plan.summarize(["10 €",undefined,"12,50 €"]),{sum:22.5,average:11.25,unit:"€"});
  assert.equal(plan.summarize(["10 €","12 $"]),null);
  assert.equal(plan.summarize(["10 h","12"]),null);
});

test("offline shell caches every script, stylesheet, icon and manifest reference",()=>{
  const html = read("index.html");
  const manifest = JSON.parse(read("manifest.webmanifest"));
  const files = vm.runInNewContext(read("sw.js")+"\nfiles",{self:{addEventListener(){}}});
  const references = Array.from(html.matchAll(/(?:src|href)="([^"]+)"/g),match=>match[1]).filter(value=>!value.startsWith("https:"));
  for (const name of ["index.html",...references,...manifest.icons.map(icon=>icon.src)]) assert.ok(files.includes(name),name);
  for (const file of files) assert.ok(fs.statSync(path.join(directory,file)).isFile());
  for (const [,key] of html.matchAll(/data-i18n(?:-[a-z-]+)?="([^"]+)"/g)) assert.ok(english[key.replaceAll("&amp;","&")],key);
});
