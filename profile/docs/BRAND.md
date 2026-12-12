# Visual identity and images

`src/data/theme.json` is the single source for all light and dark colors. Change the values there, then run `npm run brand`. The command writes `src/styles/theme-tokens.css` and regenerates the SVG/PNG cover pairs in `public/images/blog/` using the light palette. Development and production builds run it automatically. Generated files are saved in the repository, so the deployed site does not call an image service.

`src/data/brand.json` holds font stacks, portrait and social-preview paths, and cover definitions. Component CSS should use theme tokens rather than hex colors. `src/styles/themes.css` contains only mode-specific structural styling.

## Color roles

Both modes must define the same keys. Use `paper`, `paper-deep`, and `surface` for page and card backgrounds; `ink`, `body-copy`, and `muted` for text; and `line`, `shadow-ink`, and `soft-shadow` for edges and depth. `yellow`, `coral`, `mint`, `lilac`, and `blue` are larger colored surfaces. `accent-text` is the readable coral used for links and small marks. `action`, `action-hover`, and `action-text` style primary buttons independently from larger yellow panels. The remaining keys cover navigation, focus, overlays, decoration, and article code. Keep text contrast in both modes when editing the palette.

## Cover system

Each item in `covers` needs a unique `slug`, an `accent` from the palette, and a supported `motif` (`editor` or `boundary`). Add the matching paths to the post frontmatter:

```yaml
cover: /images/blog/agent-boundaries.svg
socialImage: /images/blog/agent-boundaries.png
coverAlt: Illustration of an agent action passing through a review boundary.
```

The SVG is the sharp article image. The PNG is a 1200 × 630 social preview for services that do not display SVG previews. Covers have no embedded lettering; titles and dates stay as real page text and work in English, German, and Arabic. Add a new motif in `scripts/generate-brand.mjs` when a topic needs a distinct visual idea. Keep the palette, thick outlines, paper background, simple shapes, and clear contrast.

For an original photograph or custom illustration, save an optimized file in `public/images/blog/` and reference it in `cover`. Add `socialImage` when the article image is SVG or its social crop needs a separate composition. Write descriptive `coverAlt` and add `coverCredit` when relevant. Do not hotlink the image from a temporary generation URL; save the approved final asset here once.

## Portrait and site preview

Change `assets.portrait` in `src/data/brand.json` after saving the new portrait under `public/images/`. The header, home, about, article byline, and structured data all use that one path. The current portrait is a saved image from Elsayed's public GitHub profile.

The default 1200 × 630 social preview is `public/og.png`; change `assets.socialPreview` if you replace it. Article-specific `socialImage` takes precedence. Keep the preview legible when reduced to a small card, and verify the final crop before publishing.
