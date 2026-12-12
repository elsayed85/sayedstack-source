# Writing technical posts

Posts are written in the dashboard and stored by the Content service; the site renders them on each request. A post has a kind (article, note, snippet, talk or link), one language (`en`, `de` or `ar`), topics, tags, an optional series and position, a cover, and SEO fields. Save it as a draft until it is ready, then publish; it shows on the next page load.

For a translated post, write each language as its own post and give them the same translation key. The language switcher and search-engine alternates then connect them. A language without a translation shows the English post, marked as English, with its canonical on the English URL. The `/ar-gulf/blog/` and `/ar-eg/blog/` listings have regional interface copy but show the shared Arabic posts. Do not write separate regional versions of posts.

For local work, the development server reads the fixture posts in `tests/fixtures/content-api/` (the toolkit body in `bodies/toolkit.mdx` shows every block), or the live API with `CONTENT_API_URL`.

The article view generates a contents list from `##` and `###` headings and shows reading progress. Write descriptive headings so the contents list is useful. Use normal Markdown for prose, links, lists, quotations, tables, task lists, and footnotes. Astro supports GitHub Flavored Markdown by default.

## Post fields

The post page shows the author, publication date, reading time (computed by Content), copy and share controls, the series with previous and next parts, and related posts. A cover needs descriptive alt text; it appears before the title and as the card image in listings. The SEO fields set the page title and description, a 1200×630 social image, a canonical URL for posts first published elsewhere, and `noindex`. Talks can carry an event name and date, slides and a recording; links carry the external URL.

## Code blocks

Fenced code blocks use Expressive Code. Add a language, a filename, and optional line markers:

````mdx
```ts title="agent.ts" {2} ins={4} del={5}
const result = await runAgent(task);
if (!result.ok) return requestReview(result);

// New line
recordOutcome(result);
// Removed line
```
````

The rendered block has syntax highlighting and a copy button. `{2}` highlights a line, `ins={4}` marks an addition, and `del={5}` marks a removal. Line numbers refer to the code inside the fence.

## Components

Write the components directly; there are no `import` lines. The site provides `Accordion`, `Callout`, `Chart`, `CodeTabs`, `Comparison`, `DefinitionList`, `Equation`, `Figure`, `GitHubCode`, `IconCard`, `InlineMath`, `KeyTakeaways`, `LinkCard`, `MermaidDiagram`, `MetricGrid`, `PullQuote`, `Sources`, `Steps` and `VideoEmbed`.

Bodies are never compiled or run (ADR 0013). Content refuses a body on save, and the site refuses to render one, when it has:

- `import` or `export` lines;
- expressions that are not plain values: props may be strings, numbers, booleans, `null`, arrays and objects of those (`items={[{ title: 'A', url: 'https://…' }]}`), but not variables, function calls or template strings with `${…}`;
- event handler attributes, `javascript:` URLs, `<script>`, `<style>` or `<iframe>`;
- a component that is not in the list above.

Most blocks render to static HTML. Charts and Mermaid diagrams load their rendering libraries only on posts that use them; Mermaid starts drawing when the diagram approaches the viewport. Video embeds wait for a click before loading YouTube.

## Callouts and process steps

Use a callout for a point that deserves emphasis, not for every paragraph. `tone` accepts `note`, `tip`, or `warning`. Write the visible title in the article's language.

```mdx
<Callout tone="warning" title="Check the boundary">
  A tool result should not grant the agent new permissions.
</Callout>

<Steps
  items={[
    { title: 'Collect traces', description: 'Sample real executions.' },
    { title: 'Review failures', description: 'Group recurring patterns.' },
  ]}
/>
```

## Figures and comparison tables

Put article images in `public/images/blog/`, then reference them with an absolute site path. Every figure needs useful `alt` text. Use an empty `alt` only when the image is purely decorative and the caption already conveys everything.

```mdx
<Figure
  src="/images/blog/agent-flow.png"
  alt="Diagram showing the agent passing a tool call through a review gate"
  caption="The review gate sits between the decision and external action."
  credit="Diagram by Elsayed"
/>

<Comparison
  caption="Ways to evaluate an agent"
  columns={['Method', 'Best for', 'Watch out for']}
  rows={[
    ['Golden set', 'Known cases', 'Stale examples'],
    ['Human review', 'Nuance', 'Review time'],
  ]}
/>
```

Comparison checks that every row has the same number of cells as the column headings. Wide tables can scroll on small screens.

Figures open in a larger dialog when JavaScript is available, or in a new tab otherwise. Set `zoomLabel` in German or Arabic posts, such as `zoomLabel="Bild vergrößern"` or `zoomLabel="تكبير الصورة"`.

## Summaries, definitions, and expandable detail

Use `KeyTakeaways` near the start of a longer article so readers can scan its conclusions. `DefinitionList` introduces unfamiliar terms. `Accordion` keeps secondary details available without interrupting the main explanation.

```mdx
<KeyTakeaways
  title="Key takeaways"
  items={[
    'State the result before the implementation detail.',
    'Show what the data can and cannot prove.',
  ]}
/>

<DefinitionList
  title="Terms"
  entries={[
    { term: 'Trace', definition: 'A record of steps taken during one run.' },
    { term: 'Review gate', definition: 'A point where a person approves an action.' },
  ]}
/>

<Accordion title="Implementation notes">
  Explain the edge cases here. The reader can open this section when needed.
</Accordion>
```

Use `PullQuote` for a short authored statement or a properly attributed quotation, and `MetricGrid` for one to four real measurements. The preview labels its invented numbers as samples; published posts should use measured values.

```mdx
<PullQuote
  quote="The review boundary is part of the product behavior."
  attribution="Elsayed Abdulrahman"
/>

<MetricGrid
  items={[
    { value: '86%', label: 'Pass rate', note: 'Reviewed tasks in this run' },
    { value: '42', label: 'Reviewed traces' },
  ]}
/>
```

## Tabbed code and diagrams

`CodeTabs` compares two or more snippets in one place. Give each set a unique lowercase `id`. `label` names the tab group for screen readers. Tabs work with click, arrow keys, Home, and End. Each panel uses Expressive Code.

```mdx
<CodeTabs
  id="request-formats"
  label="Request formats"
  snippets={[
    {
      label: 'TypeScript',
      language: 'ts',
      filename: 'request.ts',
      code: `const request = { task: 'search' };`,
    },
    { label: 'JSON', language: 'json', filename: 'request.json', code: `{ "task": "search" }` },
  ]}
/>
```

`MermaidDiagram` supports flowcharts, sequence diagrams, state diagrams, and other [Mermaid syntax](https://mermaid.js.org/intro/). Its source remains available in an expandable block if rendering fails or JavaScript is unavailable. Write a clear title and caption.

```mdx
<MermaidDiagram
  title="Human review path"
  caption="An agent proposes an action before execution."
  definition={`flowchart LR
    A[Agent] --> B{Review needed?}
    B -->|Yes| C[Human review]
    B -->|No| D[Execute]
    C --> D`}
/>
```

The component uses Mermaid's strict security mode. For an Arabic or German article, translate `sourceLabel` and `errorLabel` as well.

## Equations

KaTeX renders equations at build time, with MathML for assistive technology. Use `String.raw` so LaTeX backslashes are preserved.

```mdx
<Equation
  latex={String.raw`p = \frac{n_{passed}}{n_{reviewed}}`}
  caption="Pass rate across reviewed cases."
/>

The threshold is <InlineMath latex={String.raw`p \geq 0.8`} />.
```

An invalid equation fails the build so it can be corrected before publication.

## Icons

Use `IconCard` when a recognisable technology or concept helps the explanation. Icons come from the installed Phosphor (`ph:`) and Simple Icons (`simple-icons:`) sets. Search the [Iconify icon catalog](https://icon-sets.iconify.design/) for names. Brand icons identify products; they do not imply endorsement. `tone` accepts `yellow`, `coral`, `mint`, `lilac`, or `blue`.

```mdx
<IconCard
  icon="simple-icons:openai"
  title="Model provider"
  description="The provider is one part of the workflow."
  tone="lilac"
/>
```

## Charts

Use charts for real measurements and identify the unit in the title, axis labels, or series label. `type` accepts `bar` (default), `line`, or `doughnut`. Each series must have one finite number per label. The component checks this during rendering. Keep labels short enough for a phone screen. Write `title`, `description`, and `dataLabel` in the post's language.

```mdx
<Chart
  type="bar"
  title="Task completion rate"
  description="Percentage of reviewed tasks completed in each iteration."
  labels={['Baseline', 'Iteration 1', 'Iteration 2']}
  series={[{ label: 'Completion (%)', data: [61, 74, 86] }]}
  dataLabel="View data table"
/>
```

Every chart includes a labelled canvas and an expandable HTML data table with exact values. The chart animates when it enters the viewport unless the reader prefers reduced motion. Avoid putting sensitive data in a post: all chart values are shipped to the browser.

## Video and sources

Use `VideoEmbed` only when a video adds information beyond the written explanation. It accepts a YouTube video ID, not a full URL. The page shows a lightweight play button; the privacy enhanced YouTube iframe loads after the reader clicks it. Translate `loadLabel` in German and Arabic posts.

```mdx
<VideoEmbed
  youtubeId="naQsFiNxhf4"
  title="Getting started with Astro"
  caption="A video resource for readers who prefer a walkthrough."
  loadLabel="Load video"
/>
```

`LinkCard` gives a GitHub repository, LinkedIn profile or post, YouTube channel, or other website a readable preview in the article. Use `kind="github"`, `"linkedin"`, `"youtube"`, or `"website"`. It validates the HTTPS hostname for the named services. Write a description that tells the reader why to open the link. This is an authored card; it does not depend on third-party embed scripts or promise to display remote post content.

```mdx
<LinkCard
  kind="linkedin"
  href="https://www.linkedin.com/in/elsayed85/"
  title="Connect with Sayed"
  description="Professional profile, updates, and contact details."
/>
```

`GitHubCode` includes up to 200 lines from a **public** GitHub file at a full 40-character commit hash. Set both `startLine` and `endLine`. This gives the reader a permanent source link and prevents the excerpt from changing when a branch moves. The file is fetched when the post first renders, and the rendered body is then cached until the post changes. Use `fallbackCode` so the post still renders if GitHub is temporarily unavailable, and update that fallback when you change the pinned commit.

```mdx
<GitHubCode
  owner="openai"
  repo="openai-agents-python"
  commit="050b5b2a93da8cd3f320cc9c9fc6fc2eceae42a0"
  path="examples/basic/hello_world.py"
  language="python"
  startLine={6}
  endLine={13}
  title="A minimal agent run"
  fallbackCode={`async def main():\n    agent = Agent(\n        name="Assistant",\n        instructions="You only respond in haikus.",\n    )\n\n    result = await Runner.run(agent, "Tell me about recursion in programming.")\n    print(result.final_output)`}
/>
```

For a repository overview, use `LinkCard`; for a short exact code excerpt, use `GitHubCode`. Link to the complete source when the example needs more context.

Use `Sources` for references that should be easy to audit. Each item needs a descriptive title and an HTTPS URL. Ordinary inline links remain appropriate for references inside a paragraph.

```mdx
<Sources
  title="Sources"
  items={[
    { title: 'Astro MDX guide', url: 'https://docs.astro.build/en/guides/integrations-guide/mdx/' },
    {
      title: 'Chart.js accessibility',
      url: 'https://www.chartjs.org/docs/latest/general/accessibility.html',
    },
  ]}
/>
```

The fixture [toolkit body](../tests/fixtures/content-api/bodies/toolkit.mdx) shows the blocks together. Copy its structure, then replace its sample text and numbers with your own material.
