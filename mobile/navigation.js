/* Each view and visible overlay gets one entry. Drafts never go into browser history. */
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  function attach({route, restore, closeHomeFilter, closeModal, closeSearch, toggleFocus}) {
    const drawer = document.querySelector(".sidebar");
    const modal = document.querySelector(".modal");
    const sheet = $("phoneDialog");
    const layers = [
      ["homeFilter", $("library"), () => !$("emptyState").classList.contains("hidden") && $("library").classList.contains("filtered"), closeHomeFilter],
      ["search", $("workspace"), () => $("workspace").classList.contains("searching"), closeSearch],
      ["drawer", drawer, () => drawer.classList.contains("open"), () => drawer.classList.remove("open")],
      ...["settingsPanel","shortcutsPanel"].map(id =>
        [id, $(id), () => !$(id).classList.contains("hidden"), () => $(id).classList.add("hidden")]),
      ["modal", $("modalBackdrop"), () => !$("modalBackdrop").classList.contains("hidden"), closeModal],
      ["focus", modal, () => modal.classList.contains("prompt-focus-mode"), toggleFocus],
      ["preview", $("modalForm"), () => $("previewPage")?.getAttribute("aria-pressed") === "true", () => $("previewPage").click()],
      ["reader", $("modalForm"), () => $("linkedReader")?.open, () => $("linkedReader").close()],
      ["sheet", sheet, () => sheet.open, () => sheet.close()]
    ];
    const visible = () => layers.filter(([, , open]) => open());
    function snapshot() {
      return {...route(), panels:visible().map(([key]) => key)};
    }
    const sameView = (a,b) => a.id === b.id && a.view === b.view;
    const prefix = (a,b) => a.every((name,i) => name === b[i]);
    let returning = false;
    function write(state,depth,push=false) {
      history[push ? "pushState" : "replaceState"]({flow:{...state,depth}},"");
    }
    const root = {id:null,view:null,panels:[]};
    function track() {
      if (returning) return;
      const prev = history.state?.flow || {...root,depth:0};
      const next = snapshot();
      // Preserve a search result list underneath the project opened from it.
      const keepFilter = !sameView(prev,next) && prev.panels[0] === "homeFilter";
      const depth = prev.depth - prev.panels.length + Number(keepFilter);
      let common = 0;
      if (sameView(prev,next)) {
        while (common < Math.min(prev.panels.length,next.panels.length) && prev.panels[common] === next.panels[common]) common++;
        if (common === prev.panels.length && common === next.panels.length) return;
      }
      // A project selection replaces the drawer. An edit replaces its action sheet.
      const steps = [];
      if (!sameView(prev,next)) steps.push({...next,panels:[]});
      for (let i=common+1; i<=next.panels.length; i++) steps.push({...next,panels:next.panels.slice(0,i)});
      let position = depth + common;
      if (prev.depth > position) {
        if (steps.length && prev.depth === position + 1) {
          write(steps.shift(),++position);
        } else {
          // Explicit Cancel, Save and X should not leave a redundant Back step.
          returning = true;
          history.go(position - prev.depth);
          return;
        }
      }
      for (const step of steps) write(step,++position,true);
    }
    function dismiss(keep) {
      const shown = visible();
      let count = 0;
      while (count < keep.length && shown[count]?.[0] === keep[count]) count++;
      for (const [, , ,close] of shown.slice(count).reverse()) if (close() === false) return false;
      return true;
    }
    window.addEventListener("popstate", event => {
      if (returning) { returning = false; track(); return; }
      const target = event.state?.flow || {...root,depth:0};
      if (!dismiss(target.panels)) {
        // The user opted to keep an unsaved draft, or a file is still being written.
        write(snapshot(),target.depth+1,true);
        return;
      }
      if (!sameView(target,route())) restore(target);
      // Forward must not resurrect stale form contents or a deleted project.
      const current = snapshot();
      if (!sameView(current,target) || !prefix(target.panels,current.panels)) {
        write(current,target.depth);
      }
    });
    const observer = new MutationObserver(track);
    for (const [name,node] of layers) {
      observer.observe(node, {attributes:true,attributeFilter:["class","open","aria-pressed"],subtree:node===$("modalForm")});
    }
    document.addEventListener("keydown",event => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      const top = visible().at(-1);
      if (top) {
        event.preventDefault();
        event.stopImmediatePropagation();
        top[3]();
      }
    },true);
    history.scrollRestoration = "manual";
    const previous = history.state?.flow;
    if (previous && sameView(previous,route())) write({...route(),panels:[]},previous.depth);
    else write(root,0);
    track();
    return {track};
  }
  window.FlowNavigation = {attach};
})();
