(() => {
  "use strict";

  function attach(list, move) {
    let drag;
    let frame = 0;
    let marker;

    function mark(row, after) {
      const side = after ? "after" : "before";
      if (row === marker && marker?.dataset.dropSide === side) return;
      if (marker) delete marker.dataset.dropSide;
      marker = row;
      if (marker) marker.dataset.dropSide = side;
    }

    function destination() {
      const bounds = list.getBoundingClientRect();
      if (drag.x < bounds.left || drag.x >= bounds.right || drag.y < bounds.top || drag.y >= bounds.bottom) return null;
      const before = drag.rows.find(row => {
        const rect = row.getBoundingClientRect();
        return drag.y < rect.top + rect.height / 2;
      });
      if (before) return {row: before, after: false};
      return {row: drag.rows.at(-1), after: true};
    }

    function update() {
      frame = 0;
      if (!drag?.active) return;
      if (!drag.handle.isConnected) return cancel();
      const target = destination();
      mark(target?.row || null, target?.after);
      if (!target) return;
      const bounds = list.getBoundingClientRect();
      const edge = Math.min(38, bounds.height / 3);
      const fromTop = drag.y - bounds.top;
      const fromBottom = bounds.bottom - drag.y;
      const delta = fromTop < edge ? -Math.ceil((edge - fromTop) / 3)
        : fromBottom < edge ? Math.ceil((edge - fromBottom) / 3) : 0;
      if (!delta) return;
      const previous = list.scrollTop;
      list.scrollTop += delta;
      if (previous !== list.scrollTop) schedule();
    }

    function schedule() {
      if (drag?.active && !frame) frame = requestAnimationFrame(update);
    }

    function cancel() {
      if (!drag) return;
      const {handle, pointer, source} = drag;
      drag = null;
      cancelAnimationFrame(frame);
      frame = 0;
      mark(null);
      source.classList.remove("project-reordering");
      if (handle.hasPointerCapture(pointer)) handle.releasePointerCapture(pointer);
    }

    list.addEventListener("pointerdown", event => {
      const handle = event.target.closest(".project-order-handle");
      if (!handle || !event.isPrimary || event.button !== 0 || drag) return;
      const source = handle.closest(".project-row");
      drag = {handle, source, pointer: event.pointerId, startY: event.clientY,
        rows: [...list.querySelectorAll(".project-row")].filter(row => row !== source)};
      handle.setPointerCapture(event.pointerId);
    });

    list.addEventListener("pointermove", event => {
      if (drag?.pointer !== event.pointerId) return;
      if (!drag.active && Math.abs(event.clientY - drag.startY) < 5) return;
      if (!drag.active) {
        drag.active = true;
        drag.source.classList.add("project-reordering");
      }
      drag.x = event.clientX;
      drag.y = event.clientY;
      schedule();
    });

    list.addEventListener("pointerup", event => {
      if (drag?.pointer !== event.pointerId) return;
      drag.x = event.clientX;
      drag.y = event.clientY;
      const target = drag.active && destination();
      const id = drag.source.dataset.projectRow;
      cancel();
      if (target?.row) move(id, target.row.dataset.projectRow, target.after);
    });

    for (const name of ["pointercancel", "lostpointercapture"]) {
      list.addEventListener(name, event => { if (drag?.pointer === event.pointerId) cancel(); });
    }
    window.addEventListener("blur", cancel);
    list.addEventListener("scroll", schedule, {passive: true});
    list.addEventListener("keydown", event => {
      if (event.key === "Escape" && drag) {
        event.preventDefault();
        event.stopPropagation();
        cancel();
        return;
      }
      const row = event.target.closest(".project-order-handle")?.closest(".project-row");
      if (!row || !["ArrowUp", "ArrowDown"].includes(event.key)) return;
      event.preventDefault();
      if (drag) cancel();
      const down = event.key === "ArrowDown";
      const target = down ? row.nextElementSibling : row.previousElementSibling;
      if (target) move(row.dataset.projectRow, target.dataset.projectRow, down, true);
    });

    return {cancel, get busy(){return !!drag;}};
  }

  window.FlowProjectOrder = {attach};
})();
