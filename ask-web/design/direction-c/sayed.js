const root = document.documentElement;
const themeButton = document.querySelector("[data-theme-toggle]");
try {
  const saved = localStorage.getItem("ask-preview-theme");
  if (saved === "dark" || saved === "light") root.dataset.theme = saved;
} catch {}
function updateThemeLabel() {
  themeButton?.setAttribute(
    "aria-label",
    root.dataset.theme === "dark"
      ? "Switch to light theme"
      : "Switch to dark theme",
  );
}
updateThemeLabel();
themeButton?.addEventListener("click", () => {
  root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark";
  updateThemeLabel();
  try {
    localStorage.setItem("ask-preview-theme", root.dataset.theme);
  } catch {}
});
let toastTimer;
function toast(message) {
  const node = document.querySelector("[data-toast]");
  if (!node) return;
  node.textContent = message;
  node.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    node.hidden = true;
  }, 5000);
}
async function copyText(value, input) {
  try {
    await navigator.clipboard.writeText(value);
    toast("Link copied. Keep it somewhere safe.");
  } catch {
    if (input) {
      input.focus();
      input.select();
      toast("Copy the selected link to save it.");
    } else toast("Copy the link from your browser’s address bar.");
  }
}
const dialog = document.querySelector("[data-sign-in-dialog]");
document
  .querySelectorAll("[data-sign-in]")
  .forEach((button) =>
    button.addEventListener("click", () => dialog?.showModal()),
  );
document
  .querySelector("[data-close-dialog]")
  ?.addEventListener("click", () => dialog?.close());
document
  .querySelector("[data-github-preview]")
  ?.addEventListener("click", () => {
    document.querySelector("[data-auth-note]").textContent =
      "In the finished site, this opens SayedStack’s GitHub sign-in. This preview sends nothing.";
  });
dialog?.addEventListener("click", (event) => {
  if (event.target === dialog) {
    const b = dialog.getBoundingClientRect();
    if (
      event.clientX < b.left ||
      event.clientX > b.right ||
      event.clientY < b.top ||
      event.clientY > b.bottom
    )
      dialog.close();
  }
});
const tabs = [...document.querySelectorAll("[data-mode]")];
const form = document.querySelector("[data-ask-form]");
const card = document.querySelector(".ask-card");
const question = document.querySelector("[data-question]");
let currentMode = "public";
const modes = {
  public: {
    visibility:
      "Public question. Anonymous by default. Published only after review.",
    label: "Your question",
    placeholder:
      "Something you’re curious about, stuck on, or thinking through…",
    hint: "You’ll get a secret link to read the reply. No account needed.",
    submit: "Send question",
    limit: 2000,
    success: "Your question has a home.",
  },
  private: {
    visibility: "Private conversation. Only you and Sayed can read it.",
    label: "What would you like to talk about?",
    placeholder:
      "A question you’d rather keep private, or a conversation you’d like to start…",
    hint: "Continue the conversation through your secret return link. No account needed.",
    submit: "Start conversation",
    limit: 4000,
    success: "Your conversation starts here.",
  },
  work: {
    visibility:
      "Private work conversation. Your details are never shown publicly.",
    label: "Tell me about the opportunity",
    placeholder:
      "What’s the role or project? Share the context, what you need, and anything I should know…",
    hint: "The thread is your main way to talk. Add contact details only if you prefer a reply elsewhere.",
    submit: "Send work message",
    limit: 4000,
    success: "A place to talk about the work.",
  },
};
function optionalGroup(selector, visible) {
  const group = document.querySelector(selector);
  if (!group) return;
  group.hidden = !visible;
  group.querySelectorAll("input,select").forEach((input) => {
    input.disabled = !visible;
  });
}
function updateCount() {
  if (!question) return;
  const limit = modes[currentMode].limit;
  const counter = document.querySelector("[data-count]");
  counter.textContent =
    question.value.length.toLocaleString("en") +
    " / " +
    limit.toLocaleString("en");
  counter.classList.toggle("over", question.value.length > limit);
  question.setCustomValidity(
    question.value.length > limit
      ? "This mode allows " +
          limit.toLocaleString("en") +
          " characters. Your draft is kept; shorten it or switch back."
      : "",
  );
}
function setMode(mode, focus = false) {
  if (!modes[mode] || !form) return;
  currentMode = mode;
  card.dataset.mode = mode;
  for (const tab of tabs) {
    const selected = tab.dataset.mode === mode;
    tab.setAttribute("aria-selected", String(selected));
    tab.tabIndex = selected ? 0 : -1;
    if (selected && focus) tab.focus();
  }
  document
    .querySelector("#ask-panel")
    .setAttribute("aria-labelledby", "mode-" + mode);
  const copy = modes[mode];
  document.querySelector("[data-visibility]").textContent = copy.visibility;
  document.querySelector("[data-question-label]").textContent = copy.label;
  document.querySelector("[data-hint]").textContent = copy.hint;
  document.querySelector("[data-submit-label]").textContent = copy.submit;
  question.placeholder = copy.placeholder;
  question.maxLength = copy.limit;
  optionalGroup("[data-work-fields]", mode === "work");
  optionalGroup("[data-work-purpose]", mode === "work");
  optionalGroup("[data-private-extras]", mode === "private");
  optionalGroup("[data-public-extras]", mode === "public");
  updateCount();
}
tabs.forEach((tab, index) => {
  tab.addEventListener("click", () => setMode(tab.dataset.mode));
  tab.addEventListener("keydown", (event) => {
    let next;
    if (event.key === "ArrowRight") next = (index + 1) % tabs.length;
    if (event.key === "ArrowLeft")
      next = (index + tabs.length - 1) % tabs.length;
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = tabs.length - 1;
    if (next !== undefined) {
      event.preventDefault();
      setMode(tabs[next].dataset.mode, true);
    }
  });
});
question?.addEventListener("input", updateCount);
if (form) {
  const hash = location.hash.slice(1);
  setMode(modes[hash] ? hash : "public");
  if (new URLSearchParams(location.search).has("followup")) {
    document.querySelector("[data-question-label]").textContent =
      "Your follow-up question";
    question.placeholder =
      "What would you like to understand better about the answer?";
  }
  document.querySelectorAll("[data-work-link]").forEach((link) =>
    link.addEventListener("click", () => {
      setMode("work");
      requestAnimationFrame(() => {
        question.focus({ preventScroll: true });
        document.querySelector(".ask-card").scrollIntoView({
          block: "start",
          behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
            ? "instant"
            : "smooth",
        });
      });
    }),
  );
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!question.value.trim()) {
      question.setCustomValidity("Write a message before sending.");
      question.reportValidity();
      return;
    }
    if (!form.reportValidity()) return;
    const confirmation = document.querySelector("[data-confirmation]");
    confirmation.querySelector("h2").textContent = modes[currentMode].success;
    const link = new URL("conversation.html#design-preview", location.href)
      .href;
    confirmation.querySelector("[data-return-link]").value = link;
    confirmation
      .querySelector("[data-return-link]")
      .setAttribute("aria-label", "Your secret return link preview");
    form.hidden = true;
    confirmation.hidden = false;
    confirmation.focus();
  });
  document.querySelector("[data-reset-form]")?.addEventListener("click", () => {
    form.hidden = false;
    document.querySelector("[data-confirmation]").hidden = true;
    question.focus();
  });
  document
    .querySelector("[data-copy-return]")
    ?.addEventListener("click", () => {
      const input = document.querySelector("[data-return-link]");
      void copyText(input.value, input);
    });
}
const topicButtons = [...document.querySelectorAll("[data-topic]")];
let showEmpty = false;
function filterQuestions(topic = "all") {
  const list = document.querySelector("[data-answer-list]");
  if (!list) return;
  let matches = 0;
  list.querySelectorAll("[data-card-topic]").forEach((card) => {
    card.hidden = topic !== "all" && card.dataset.cardTopic !== topic;
    if (!card.hidden) matches++;
  });
  list.hidden = showEmpty || matches === 0;
  document.querySelector("[data-empty-state]").hidden = !list.hidden;
  document.querySelector("[data-empty-text]").textContent =
    topic === "all"
      ? "Answered public questions will appear here. Have something in mind?"
      : "No answered questions in this topic yet. You can ask the first one.";
}
topicButtons.forEach((button) =>
  button.addEventListener("click", () => {
    for (const other of topicButtons)
      other.setAttribute("aria-pressed", String(other === button));
    showEmpty = false;
    document.querySelector("[data-empty-toggle]").textContent =
      "Preview empty state";
    filterQuestions(button.dataset.topic);
  }),
);
document
  .querySelector("[data-empty-toggle]")
  ?.addEventListener("click", (event) => {
    showEmpty = !showEmpty;
    event.currentTarget.textContent = showEmpty
      ? "Show example answer"
      : "Preview empty state";
    filterQuestions(
      document.querySelector("[data-topic][aria-pressed=true]").dataset.topic,
    );
  });
document
  .querySelector("[data-sort]")
  ?.addEventListener("change", () =>
    toast("Example content only. Live answers will use this sorting order."),
  );
document.querySelector("[data-like]")?.addEventListener("click", () => {
  dialog?.showModal();
});
document
  .querySelector("[data-share]")
  ?.addEventListener("click", () => void copyText(location.href));
document.querySelectorAll("[data-copy-thread-link]").forEach((button) =>
  button.addEventListener("click", () => {
    const url = new URL("conversation.html#design-preview", location.href).href;
    void copyText(url);
  }),
);
document
  .querySelector("[data-reply-form]")
  ?.addEventListener("submit", (event) => {
    event.preventDefault();
    const input = document.querySelector("#reply");
    if (!input.value.trim()) return;
    const message = document.createElement("div");
    message.className = "message message-you";
    const label = document.createElement("span");
    label.className = "message-author";
    label.textContent = "You · preview message";
    const text = document.createElement("p");
    text.dir = "auto";
    text.textContent = input.value;
    message.append(label, text);
    document.querySelector("[data-messages]").append(message);
    input.value = "";
    toast("Preview reply added locally. Nothing was sent.");
  });
