document.querySelector("[data-theme-toggle]")?.addEventListener("click", () => {
  const root = document.documentElement;
  root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark";
});
const modes = [...document.querySelectorAll("[data-mode]")];
document
  .querySelector("[data-work-link]")
  ?.addEventListener("click", (event) => {
    event.preventDefault();
    document.querySelector('[data-mode="work"]')?.click();
    document
      .querySelector(".askbox")
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
  });
for (const mode of modes)
  mode.addEventListener("click", () => {
    for (const tab of modes)
      tab.setAttribute("aria-selected", String(tab === mode));
    const value = mode.dataset.mode;
    document
      .querySelector("[data-work-fields]")
      ?.toggleAttribute("hidden", value !== "work");
    const note = document.querySelector("[data-mode-note]");
    if (note)
      note.textContent =
        value === "public"
          ? "Anonymous by default. Your question can appear with Sayed’s answer."
          : value === "private"
            ? "Only you and Sayed can read this conversation."
            : "A private conversation about hiring or freelance work.";
  });
document.querySelectorAll("form").forEach((form) =>
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const note = document.querySelector("[data-demo-note]");
    if (note) {
      note.hidden = false;
      note.textContent = "Design preview only — nothing was sent.";
    }
  }),
);
document.querySelectorAll("[data-demo-action]").forEach((button) =>
  button.addEventListener("click", () => {
    const note = document.querySelector("[data-demo-note]");
    if (note) {
      note.hidden = false;
      note.textContent =
        "Design preview only — this action is shown for layout review.";
    }
  }),
);
