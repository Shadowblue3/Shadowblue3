# Shadowblue profile cards

Edit only `profile/config.json` for your bio, stack, featured projects, and links.

## Local workflow

```bash
npm install
npm run fetch   # optional locally; requires GITHUB_TOKEN
npm run render
npm run check
npm run preview
```

Open `http://localhost:4173/preview/index.html` for the light/dark preview. The generated `README.md` and `profile/cards/*.svg` are ready to commit.

## GitHub Actions

The workflow uses the repository's built-in `GITHUB_TOKEN`, refreshes GitHub data daily, on demand, and when files under `profile/` change (excluding generated cards). On the first run, `npm install` creates `package-lock.json`; the workflow commits it with the generated README/cards. Run `npm install` locally and commit the resulting lockfile before your first push if you want the lockfile present from the start.

If `GITHUB_TOKEN` is missing, `fetch.mjs` exits successfully without creating live metrics. Cards that need metrics then display an explicit `SAMPLE DATA` label.

The GitHub Actions fetch downloads your GitHub avatar to `profile/avatar.png`; local rendering uses a pixel-art placeholder until that file exists. The renderer downloads JetBrains Mono and embeds per-card subsets when network access is available. `simple-icons` supplies brand marks; missing marks fall back to small line icons.
