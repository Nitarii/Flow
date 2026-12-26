window.FlowMobile = true;
(() => {
  const html = document.documentElement;
  const mode = matchMedia("(display-mode: standalone)");
  let promptEvent;
  let prompting = false;
  function setPrompt(event) {
    promptEvent = event;
    // Chrome can provide the prompt after the installation guide has opened.
    html.classList.toggle("install-ready",!!event);
  }
  function installed() {
    html.classList.add("installed");
    setPrompt(null);
  }
  if (mode.matches || navigator.standalone) installed();
  window.addEventListener("appinstalled", installed);
  window.addEventListener("beforeinstallprompt", event => {
    if (mode.matches || navigator.standalone) return;
    event.preventDefault();
    html.classList.remove("installed");
    setPrompt(event);
  });
  window.requestFlowInstall = async fallback => {
    if (prompting) return;
    if (!promptEvent) return fallback();
    // prompt() must run in a user gesture and each event is single-use.
    const event = promptEvent;
    setPrompt(null);
    prompting = true;
    try {
      await event.prompt();
      if ((await event.userChoice).outcome === "accepted") installed();
    } catch {
      fallback();
    } finally {
      prompting = false;
    }
  };
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js", {updateViaCache:"none"}).catch(console.warn);
  }
})();
