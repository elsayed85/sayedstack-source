// Client behaviour for CodeTabs blocks in post bodies; loaded by ../article-blocks.ts.
document.querySelectorAll<HTMLElement>('[data-code-tabs]').forEach((group) => {
  const tabs = [...group.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
  const panels = [...group.querySelectorAll<HTMLElement>('[role="tabpanel"]')];

  function select(index: number, focus = false) {
    tabs.forEach((tab, i) => {
      tab.setAttribute('aria-selected', String(i === index));
      tab.tabIndex = i === index ? 0 : -1;
    });
    panels.forEach((panel, i) => {
      panel.hidden = i !== index;
    });
    if (focus) tabs[index]?.focus();
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => select(index));
    tab.addEventListener('keydown', (event) => {
      const direction = document.documentElement.dir === 'rtl' ? -1 : 1;
      const next =
        event.key === 'ArrowRight'
          ? index + direction
          : event.key === 'ArrowLeft'
            ? index - direction
            : event.key === 'Home'
              ? 0
              : event.key === 'End'
                ? tabs.length - 1
                : -1;
      if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      select((next + tabs.length) % tabs.length, true);
    });
  });
});

export {};
