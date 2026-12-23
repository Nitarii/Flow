((root) => {
  "use strict";

  const maxBytes = 25 * 1024 * 1024;
  const maxCount = 32;
  const clipboardMime = "application/x-flow-files";
  const clipboardType = "web " + clipboardMime;
  const bitmapTypes = new Set(["image/png", "image/jpeg", "image/gif", "image/webp", "image/bmp", "image/avif"]);
  let database;

  function normalize(value) {
    if (!Array.isArray(value) || value.length > maxCount) throw new Error("Invalid attachments");
    const entries = new Set();
    return value.map(item => {
      if (!item || typeof item.id !== "string" || !/^[0-9a-f]{64}$/.test(item.id)
          || typeof item.name !== "string" || !item.name.trim() || item.name.length > 255
          || /[\\/\u0000-\u001f\u007f]/.test(item.name) || /^\.{1,2}$/.test(item.name)
          || typeof item.type !== "string" || !/^(?:[\w.+-]+\/[\w.+-]+)?$/.test(item.type) || item.type.length > 100
          || !Number.isInteger(item.size) || item.size < 0 || item.size > maxBytes) {
        throw new Error("Invalid attachment");
      }
      const key = JSON.stringify([item.id, item.name, item.type]);
      if (entries.has(key)) throw new Error("Duplicate attachment");
      entries.add(key);
      return {id: item.id, name: item.name, type: item.type, size: item.size};
    });
  }

  async function digest(blob) {
    const hash = await root.crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
    return Array.from(new Uint8Array(hash), value => value.toString(16).padStart(2, "0")).join("");
  }

  async function describe(file, name = file.name) {
    if (file.size > maxBytes) throw new RangeError("Attachment too large");
    const safeName = (name || "image.png").replace(/[\\/\u0000-\u001f\u007f]/g, "_").trim().slice(0, 255);
    const id = await digest(file);
    return normalize([{id, name: !safeName || /^\.{1,2}$/.test(safeName) ? "attachment" : safeName,
      type: file.type, size: file.size}])[0];
  }

  function open() {
    if (!database) {
      database = new Promise((resolve, reject) => {
        const request = indexedDB.open("projectflow.attachments", 1);
        request.onupgradeneeded = () => request.result.createObjectStore("files");
        request.onsuccess = () => {
          request.result.onversionchange = () => { request.result.close(); database = null; };
          resolve(request.result);
        };
        request.onerror = () => reject(request.error);
      }).catch(error => { database = null; throw error; });
    }
    return database;
  }

  async function get(item) {
    const db = await open();
    const blob = await new Promise((resolve, reject) => {
      const request = db.transaction("files").objectStore("files").get(item.id);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    if (!(blob instanceof Blob) || blob.size !== item.size) throw new Error("Attachment unavailable");
    return blob.slice(0, blob.size, item.type);
  }

  async function put(blobs) {
    if (!blobs.size) return;
    const db = await open();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction("files", "readwrite");
      transaction.oncomplete = resolve;
      transaction.onabort = () => reject(transaction.error || new Error("Attachment write cancelled"));
      const files = transaction.objectStore("files");
      for (const [id, blob] of blobs) files.put(blob, id);
    });
  }

  function references(state) {
    const items = new Map();
    for (const project of state.projects) {
      for (const task of project.tasks) {
        for (const item of task.attachments || []) {
          if (items.has(item.id) && items.get(item.id).size !== item.size) throw new Error("Inconsistent attachment");
          items.set(item.id, item);
        }
      }
    }
    return items;
  }

  async function exportFiles(items) {
    const files = Object.create(null);
    for (const [id, item] of items) {
      const blob = await get(item);
      files[id] = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.slice(reader.result.indexOf(",") + 1));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
      });
    }
    return files;
  }

  async function importFiles(items, files) {
    const blobs = new Map();
    if (!items.size) return blobs;
    if (!files || typeof files !== "object" || Array.isArray(files)) throw new Error("Missing attachments");
    for (const [id, item] of items) {
      const encoded = files[id];
      if (typeof encoded !== "string" || encoded.length !== 4 * Math.ceil(item.size / 3)) {
        throw new Error("Invalid attachment length");
      }
      const binary = atob(encoded);
      const bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
      const blob = new Blob([bytes], {type: item.type});
      if (blob.size !== item.size || await digest(blob) !== id) throw new Error("Invalid attachment contents");
      blobs.set(id, blob);
    }
    return blobs;
  }

  async function packClipboard(items, read) {
    const metadata = new TextEncoder().encode(JSON.stringify(items));
    const header = new DataView(new ArrayBuffer(4));
    header.setUint32(0, metadata.length);
    return new Blob([header.buffer, metadata, ...await Promise.all(items.map(read))], {type: clipboardMime});
  }

  async function* unpackClipboard(bundle) {
    if (bundle.size < 4) throw new Error("Invalid clipboard contents");
    const length = new DataView(await bundle.slice(0, 4).arrayBuffer()).getUint32(0);
    if (length > 128 * 1024 || 4 + length > bundle.size) throw new Error("Invalid clipboard metadata");
    let offset = 4 + length;
    const items = normalize(JSON.parse(await bundle.slice(4, offset).text()));
    if (offset + items.reduce((size, item) => size + item.size, 0) !== bundle.size) {
      throw new Error("Invalid clipboard size");
    }
    for (const item of items) {
      const blob = bundle.slice(offset, offset + item.size, item.type);
      if (await digest(blob) !== item.id) throw new Error("Invalid clipboard attachment");
      offset += item.size;
      yield {item, blob};
    }
  }

  async function toPng(blob) {
    if (blob.type === "image/png") return blob;
    const image = await createImageBitmap(blob);
    try {
      if (image.width * image.height > 32 * 1024 * 1024) throw new Error("Image too large");
      const canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      canvas.getContext("2d").drawImage(image, 0, 0);
      return await new Promise((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error("Image conversion failed")), "image/png"));
    } finally {
      image.close();
    }
  }

  const api = {maxBytes, maxCount, clipboardType, bitmapTypes, normalize, describe, get, put,
    references, exportFiles, importFiles, packClipboard, unpackClipboard, toPng};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.FlowAttachments = api;
})(typeof window === "undefined" ? globalThis : window);
