(() => {
  "use strict";
  const files = window.FlowAttachments;

  function mount(panel, initial, t, notify) {
    let items = initial.slice();
    let pending = false;
    let disposed = false;
    const drafts = new Map();
    const urls = new Set();
    const input = panel.querySelector("input");
    const list = panel.querySelector("ul");
    const copyAll = panel.querySelector("[data-copy-attachments]");
    const submit = panel.closest("form").querySelector('[type="submit"]');
    const key = item => JSON.stringify([item.id, item.name, item.type]);
    const read = item => Promise.resolve(drafts.get(item.id)).then(blob => blob || files.get(item));

    function clearUrls() {
      for (const url of urls) URL.revokeObjectURL(url);
      urls.clear();
    }

    function showPreview(row, item) {
      if (!files.bitmapTypes.has(item.type)) return;
      const image = document.createElement("img");
      image.alt = "";
      image.width = 44;
      image.height = 44;
      image.loading = "lazy";
      image.decoding = "async";
      image.addEventListener("error", () => image.remove(), {once: true});
      row.prepend(image);
      read(item).then(blob => {
        if (disposed || !row.isConnected) return;
        const url = URL.createObjectURL(blob);
        urls.add(url);
        image.src = url;
      }).catch(() => image.remove());
    }

    function draw() {
      clearUrls();
      copyAll.hidden = items.length < 2;
      list.replaceChildren();
      items.forEach((item, index) => {
        const row = document.createElement("li");
        const name = document.createElement("span");
        name.className = "attachment-name";
        name.title = item.name;
        name.textContent = item.name;
        row.append(name);
        for (const [action, label] of [["copy", "Copier"], ["download", "Télécharger le fichier"], ["remove", "Retirer le fichier"]]) {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "ghost-button compact";
          button.dataset.action = action;
          button.dataset.index = index;
          button.textContent = t(label);
          button.setAttribute("aria-label", t("{action} · {name}", {action: t(label), name: item.name}));
          row.append(button);
        }
        list.append(row);
        showPreview(row, item);
      });
    }

    async function run(action, message) {
      if (pending || disposed || panel.inert) return;
      pending = submit.disabled = true;
      panel.setAttribute("aria-busy", "true");
      try { await action(); }
      catch (error) { if (!disposed) notify(t(message)); console.warn("Flow attachments:", error); }
      finally {
        pending = submit.disabled = false;
        panel.removeAttribute("aria-busy");
      }
    }

    async function addEntries(entries) {
      const existing = new Set(items.map(key));
      let skipped = false;
      try {
        for await (const {item, blob} of entries) {
          if (disposed) return;
          if (existing.has(key(item))) continue;
          if (items.length === files.maxCount) { skipped = true; break; }
          if (blob) drafts.set(item.id, blob);
          items.push(item);
          existing.add(key(item));
        }
      } finally {
        if (!disposed) draw();
      }
      if (disposed) return;
      if (skipped) notify(t("32 pièces jointes maximum par tâche."));
    }

    async function* describeAll(blobs) {
      let skipped = false;
      for (const blob of blobs) {
        if (blob.size > files.maxBytes) { skipped = true; continue; }
        yield {item: await files.describe(blob), blob};
      }
      if (skipped && !disposed) notify(t("Les fichiers de plus de 25 Mo ont été ignorés."));
    }

    function add(blobs) {
      if (blobs.length) return run(() => addEntries(describeAll(blobs)), "Impossible d’ajouter les fichiers.");
    }

    async function* clipboardEntries(clipboard) {
      for (const entry of clipboard) {
        if (entry.types.includes(files.clipboardType)) {
          yield* files.unpackClipboard(await entry.getType(files.clipboardType));
        } else if (entry.types.includes("image/png")) {
          yield* describeAll([await entry.getType("image/png")]);
        }
      }
    }

    function paste() {
      return run(async () => {
        const clipboard = await navigator.clipboard.read();
        if (!clipboard.some(entry => entry.types.includes(files.clipboardType) || entry.types.includes("image/png"))) {
          notify(t("Le presse-papiers ne contient aucune image ni pièce jointe Flow."));
          return;
        }
        await addEntries(clipboardEntries(clipboard));
      }, "Impossible de lire le presse-papiers. Essaie Ctrl+V ou ajoute le fichier.");
    }

    function onPaste(event) {
      const clipboard = event.clipboardData;
      const blobs = [...(clipboard?.files || [])];
      if (clipboard?.types.includes(files.clipboardType)) {
        event.preventDefault();
        paste();
      } else if (blobs.length) {
        event.preventDefault();
        add(blobs);
      }
    }

    async function copy(selection) {
      const formats = {};
      const custom = ClipboardItem.supports(files.clipboardType);
      const bitmap = selection.length === 1 && files.bitmapTypes.has(selection[0].type);
      if (!custom && !bitmap) throw new Error("Unsupported clipboard format");
      const sources = new Map();
      const readOnce = item => {
        if (!sources.has(item)) sources.set(item, read(item));
        return sources.get(item);
      };
      if (custom) formats[files.clipboardType] = files.packClipboard(selection, readOnce);
      if (bitmap) formats["image/png"] = readOnce(selection[0]).then(files.toPng);
      await navigator.clipboard.write([new ClipboardItem(formats)]);
      const message = selection.length > 1 ? "Pièces jointes copiées. Utilise Coller dans une tâche Flow."
        : bitmap ? "Image copiée" : "Fichier copié. Utilise Coller dans une tâche Flow.";
      if (!disposed) notify(t(message));
    }

    input.addEventListener("change", () => {
      add([...input.files]);
      input.value = "";
    });
    panel.addEventListener("dragover", event => {
      if (event.dataTransfer.types.includes("Files")) event.preventDefault();
    });
    panel.addEventListener("drop", event => {
      if (!event.dataTransfer.files.length) return;
      event.preventDefault();
      add([...event.dataTransfer.files]);
    });
    panel.querySelector("[data-paste-attachment]").addEventListener("click", paste);
    copyAll.addEventListener("click", () => run(() => copy(items.slice()), "Impossible de copier les pièces jointes."));
    list.addEventListener("click", event => {
      const button = event.target.closest("button[data-index]");
      const index = Number(button?.dataset.index);
      const item = items[index];
      if (!item || pending || panel.inert) return;
      if (button.dataset.action === "remove") {
        items.splice(index, 1);
        if (!items.some(other => other.id === item.id)) drafts.delete(item.id);
        draw();
        (list.children[index]?.querySelector("button[data-action='remove']") ||
          list.lastElementChild?.querySelector("button[data-action='remove']") || input).focus();
      } else if (button.dataset.action === "copy") {
        run(() => copy([item]), "Copie impossible. Tu peux télécharger le fichier.");
      } else if (button.dataset.action === "download") {
        run(async () => {
          const blob = await read(item);
          if (disposed) return;
          const url = URL.createObjectURL(blob);
          const link = document.createElement("a");
          link.href = url;
          link.download = item.name;
          link.click();
          setTimeout(() => URL.revokeObjectURL(url), 10000);
        }, "Ce fichier est indisponible.");
      }
    });
    document.addEventListener("paste", onPaste);
    draw();
    return {
      get items() { return items; },
      get pending() { return pending; },
      save: () => drafts.size ? files.put(drafts) : null,
      dispose() {
        disposed = true;
        document.removeEventListener("paste", onPaste);
        clearUrls();
        drafts.clear();
      }
    };
  }

  window.FlowAttachmentEditor = {mount};
})();
