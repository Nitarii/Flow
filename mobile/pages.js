/* Small offline Markdown subset. Never interpret HTML or arbitrary link schemes. */
((root) => {
  "use strict";
  const $ = id => document.getElementById(id);
  function markdown(text, esc, resolve) {
    function inline(line) {
      const parts = [];
      let cursor = 0;
      const tokens = /\*\*[^*\n]+\*\*|`[^`\n]+`|\[\[([^\[\]\n]+)\]\]|\[([^\[\]\n]+)\]\((https?:\/\/[^\s<>"')]+)\)|https?:\/\/[^\s<>"']+/g;
      for (const match of line.matchAll(tokens)) {
        const word = match[0];
        parts.push(esc(line.slice(cursor,match.index)));
        if (word.startsWith("**")) parts.push(`<strong>${esc(word.slice(2,-2))}</strong>`);
        else if (word[0] === "\x60") parts.push(`<code>${esc(word.slice(1,-1))}</code>`);
        else if (match[1]) {
          const index = resolve?.(match[1]);
          parts.push(Number.isInteger(index) && index>=0 ? `<button type="button" class="wiki-link" data-jump="${index}">${esc(match[1])}</button>` : esc(word));
        } else parts.push(`<a href="${esc(match[3] || word)}" target="_blank" rel="noopener noreferrer">${esc(match[2] || word)}</a>`);
        cursor = match.index + word.length;
      }
      return parts.join("") + esc(line.slice(cursor));
    }
    let code = false;
    const rendered = text.split(/\r?\n/).map((line,i) => {
      if (/^```/.test(line)) {
        code = !code;
        return code ? "<pre><code>" : "</code></pre>";
      }
      if (code) return esc(line)+"\n";
      const check = /^[-*] \[([ xX])\] (.*)/.exec(line);
      if (check) return `<label><input type="checkbox" data-line="${i}" ${check[1] !== " " ? "checked" : ""}><span>${inline(check[2])}</span></label>`;
      const heading = /^(#{1,3}) (.*)/.exec(line);
      if (heading) {
        const h = "h" + (heading[1].length+1);
        return `<${h}>${inline(heading[2])}</${h}>`;
      }
      if (/^[-*] /.test(line)) return `<div class="bullet">${inline(line.slice(2))}</div>`;
      if (line.startsWith("> ")) return `<blockquote>${inline(line.slice(2))}</blockquote>`;
      return line ? `<div>${inline(line)}</div>` : "<br>";
    }).join("");
    return rendered + (code ? "</code></pre>" : "");
  }

  function attach({t,esc,icon,open,close}) {
    function render(project,query) {
      const pages = project.pages || [];
      const filtered = pages.filter(page => FlowWorkspace.matches(page,query));
      $("pages").innerHTML = filtered.map(page => `
        <button class="page-card" data-page="${esc(page.id)}">
          ${icon("page")}<strong>${esc(page.title)}</strong>
          <span>${esc(page.body.slice(0,200).replace(/^(?:#{1,3}|[-*>]) /gm,""))}</span>
        </button>`).join("") + (query ? "" : `<button type="button" class="page-card add-page">
          ${icon("plus")}${t("Nouvelle page")}</button>`);
      if (!filtered.length && query) $("pages").innerHTML = `<p class="blank-hint">${t("Aucun résultat")}</p>`;
      $("pages").onclick = event => {
        const button = event.target.closest("button");
        if (button) open(button.dataset.page);
      };
    }
    function edit(page,save,remove,siblings) {
      // Wiki links are title-based and scoped to the current project.
      const linked = siblings.filter(item=>item!==page);
      const key = value => value.trim().toLowerCase();
      const names = new Map();
      linked.forEach(({title},i)=>{
        const name = key(title);
        names.set(name,names.has(name) ? -1 : i);
      });
      const resolve = title => names.get(key(title));
      const form = $("modalForm");
      const tools = [
        [t("Titre de section"),"H","# "],
        [t("Gras"),"<b>B</b>","**","**"],
        [t("Liste"),icon("list"),"- "],
        [t("Checklist"),icon("tickbox"),"- [ ] "],
        [t("Citation"),"❞","> "],
      ];
      form.innerHTML = `
        <div class="form-field">
          <input name="name" id="pageName" maxlength="120" placeholder="${t("Titre de la page")}" aria-label="${t("Titre de la page")}" value="${esc(page?.title || "")}">
        </div>
        <div class="page-tools">
          ${tools.map(([name,label],i)=>`<button type="button" title="${name}" aria-label="${name}" data-format="${i}">${label}</button>`).join("")}
          <button type="button" id="downloadPage" aria-label="${t("Exporter en Markdown")}" title="${t("Exporter en Markdown")}">${icon("download")}</button>
          <button type="button" id="previewPage" aria-pressed="false">${t("Aperçu")}</button>
        </div>
        <div class="form-field">
          <textarea id="pageText" name="body" aria-label="${t("Contenu de la page")}" placeholder="${t("Commence à écrire… Le Markdown est accepté.")}">${esc(page?.body || "")}</textarea>
          <div id="previewText" hidden></div>
        </div>
        ${linked.length ? `<select id="insertPageLink" class="select-control" aria-label="${t("Lier une page")}">
          <option value="">${t("Lier une page")}</option>${linked.map((item,i)=>resolve(item.title)===i && !item.title.includes("]") ?
            `<option value="${i}">${esc(item.title)}</option>` : "").join("")}</select>` : ""}
        <dialog id="linkedReader" aria-labelledby="readerTitle">
          <header><h2 id="readerTitle"></h2><button type="button" class="plain" aria-label="${t("Fermer")}">${icon("close")}</button></header>
          <div class="read-page"></div>
        </dialog>
        ${page?.revisions?.length ? `<details id="revisions" class="advanced">
          <summary>${t("Historique de la page")} · ${page.revisions.length}</summary>
          ${page.revisions.map((version,i)=>`<button type="button" class="ghost-button" data-restore="${i}">
            <span>${esc(new Date(version.savedAt).toLocaleString(document.documentElement.lang))} · ${esc(version.title)}</span>
            <strong>${t("Restaurer")}</strong></button>`).join("")}</details>` : ""}
        <div class="modal-actions">
          <div>${page ? `<button type="button" class="danger-button" id="deletePage">${t("Supprimer")}</button>` : ""}</div>
          <div class="modal-actions-right">
            <button type="button" class="ghost-button" data-modal-cancel>${t("Annuler")}</button>
            <button type="submit" class="primary-button">${t("Enregistrer")}</button>
          </div>
        </div>`;
      const body = $("pageText"), preview = $("previewText"), name = $("pageName");
      const title = () => name.value.trim() || body.value.trim().split("\n",1)[0].replace(/^#+ /,"").slice(0,120) || t("Sans titre");
      const insert = $("insertPageLink"), reader = $("linkedReader");
      if (insert) insert.onchange = () => {
        if (insert.value==="") return;
        const text = "[["+linked[insert.value].title+"]]";
        body.setRangeText(text,body.selectionStart,body.selectionEnd,"end");
        name.setCustomValidity("");
        insert.value = "";
        body.focus();
      };
      function backlinks() {
        if (!page) return "";
        const incoming = linked.map((item,i) => {
          const refs = item.body.matchAll(/\[\[([^\[\]\n]+)\]\]/g);
          if (![...refs].some(([,ref]) => key(ref)===key(page.title))) return "";
          return `<button type="button" class="wiki-link" data-jump="${i}">${esc(item.title)}</button>`;
        }).join("");
        return incoming ? `<aside><strong>${t("Pages qui citent celle-ci")}</strong>${incoming}</aside>` : "";
      }
      reader.querySelector("button").onclick = () => reader.close();
      preview.onclick = e => {
        const jump = e.target.closest("[data-jump]");
        if (!jump) return;
        e.preventDefault();
        const target = linked[jump.dataset.jump];
        $("readerTitle").textContent = target.title;
        const content = reader.querySelector(".read-page");
        content.innerHTML = markdown(target.body,esc);
        for (const input of content.querySelectorAll("input")) input.disabled = true;
        reader.showModal();
        reader.scrollTop = 0;
      };
      function toggle() {
        body.hidden = !body.hidden;
        preview.hidden = !body.hidden;
        $("previewPage").textContent = body.hidden ? t("Modifier") : t("Aperçu");
        $("previewPage").setAttribute("aria-pressed", body.hidden);
        for (const btn of form.querySelectorAll("[data-format]")) btn.hidden = body.hidden;
        if (insert) insert.hidden = body.hidden;
        if (body.hidden) preview.innerHTML = markdown(body.value,esc,resolve) + backlinks();
        else body.focus();
      }
      $("previewPage").onclick = toggle;
      for (const button of form.querySelectorAll("[data-restore]")) {
        button.onclick = () => {
          if (!confirm(t("Charger cette version dans l’éditeur ? Le brouillon actuel sera remplacé."))) return;
          const previous = page.revisions[button.dataset.restore];
          name.value = previous.title;
          name.setCustomValidity("");
          body.value = previous.body;
          if (body.hidden) toggle();
          $("revisions").open = false;
          body.focus();
        };
      }
      preview.onchange = event => {
        const input = event.target;
        const lines = body.value.split("\n");
        const i = Number(input.dataset.line);
        lines[i] = lines[i].replace(/\[[ xX]\]/,input.checked ? "[x]" : "[ ]");
        body.value = lines.join("\n");
      };
      for (const button of form.querySelectorAll("[data-format]")) {
        button.onclick = () => {
          const [,,start,end] = tools[button.dataset.format];
          const from = body.selectionStart, to = body.selectionEnd;
          const i = end || !from ? from : body.value.lastIndexOf("\n",from-1)+1;
          const text = body.value.slice(i,to);
          const next = end ? start + text + end : text.split("\n").map(line => start + line).join("\n");
          body.setRangeText(next,i,to,"end");
          if (end) body.setSelectionRange(from+start.length,to+start.length);
          body.focus();
        };
      }
      $("downloadPage").onclick = () => {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob(["# ",title(),"\n\n",body.value],{type:"text/markdown;charset=utf-8"}));
        a.download = title().replace(/[\\/:*?"<>|]/g,"-") + ".md";
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href),1000);
      };
      form.querySelector("[data-modal-cancel]").onclick = () => close();
      if (page) $("deletePage").onclick = () => {
        if (confirm(t("Supprimer la page « {title} » ?", {title:page.title}))) remove();
      };
      form.onsubmit = event => {
        event.preventDefault();
        if (!body.value.trim() && !name.value.trim()) {
          name.setCustomValidity(t("Écris un titre ou du texte."));
          name.reportValidity();
          return;
        }
        save({title:title(),body:body.value});
      };
      body.oninput = () => name.setCustomValidity("");
    }
    return {render,edit};
  }
  if (typeof module !== "undefined" && module.exports) module.exports = {markdown};
  else root.FlowPages = {attach};
})(globalThis);
