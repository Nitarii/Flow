window.FlowMobile = true;
(() => {
  const mode = matchMedia("(display-mode: standalone)");
  let promptEvent;
  function installed() {
    document.documentElement.classList.add("installed");
    promptEvent = null;
  }
  if (mode.matches || navigator.standalone) installed();
  window.addEventListener("appinstalled", installed);
  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    promptEvent = event;
  });
  window.requestFlowInstall = async fallback => {
    if (!promptEvent) return fallback();
    const event = promptEvent;
    promptEvent = null;
    try {
      await event.prompt();
      if ((await event.userChoice).outcome === "accepted") installed();
    } catch { fallback(); }
  };
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js", {updateViaCache:"none"}).catch(console.warn);
  }
})();