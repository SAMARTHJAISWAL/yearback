// Apply the saved light/dark choice before first paint (the CSP forbids inline scripts).
try {
  const t = localStorage.getItem("yearback:theme");
  if (t === "light" || t === "dark") document.documentElement.dataset.theme = t;
} catch {
  /* storage blocked: follow the system */
}
