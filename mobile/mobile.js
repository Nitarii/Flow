window.FlowMobile = true;
(() => {
  const html = document.documentElement;
  const mode = matchMedia("(display-mode: standalone)");
  const browserOnly = window.frameElement?.id === "flowBrowser";
  let promptEvent;
  let prompting = false;
  function setPrompt(event) {
    promptEvent = event;
    html.classList.toggle("install-ready",!!event);
  }
  function displayMode() {
    html.classList.toggle("standalone",mode.matches || !!navigator.standalone);
    if (html.classList.contains("standalone")) setPrompt(null);
  }
  html.classList.toggle("browser-only",browserOnly);
  displayMode();
  mode.addEventListener("change",displayMode);

  // Android can report both "accepted" and "appinstalled" before the WebAPK
  // is created. Neither proves that an icon exists or that the app can launch.
  function requested() {
    html.classList.add("install-requested");
    setPrompt(null);
  }
  window.addEventListener("appinstalled",requested);
  window.addEventListener("beforeinstallprompt", event => {
    if (browserOnly || mode.matches || navigator.standalone) return;
    event.preventDefault();
    html.classList.remove("install-requested");
    setPrompt(event);
  });
  window.requestFlowInstall = async showGuide => {
    if (prompting) return;
    if (!promptEvent) return showGuide();
    // prompt() must run in a user gesture and each event is single-use.
    const event = promptEvent;
    setPrompt(null);
    prompting = true;
    try {
      await event.prompt();
      if ((await event.userChoice).outcome === "accepted") requested();
      else return;
    } catch {
      // A stale or rejected browser prompt must leave the manual options usable.
    } finally {
      prompting = false;
    }
    showGuide();
  };
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js", {updateViaCache:"none"}).catch(console.warn);
  }
})();
