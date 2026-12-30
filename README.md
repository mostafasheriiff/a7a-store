# A7A Store

A fast, modern, **$0 forever** APK & project release hub built for testing apps with friends.

- **Hosting:** GitHub Pages (free, HTTPS, automatic deploys on push)
- **APK Storage & Versioning:** GitHub Releases (up to **2 GB per file**, direct downloads, real download counts)
- **Bug Tracking:** GitHub Issues (built-in templates linked directly from every app modal)
- **Phone Installs:** Built-in local QR code generator + PWA ("Add to Home Screen" on Android)

## Live URL

`https://mostafasheriiff.github.io/a7a-store/`

---

## How to Release a New APK (30 seconds)

### Option 1 — GitHub Web UI (No Terminal Needed)
1. Go to **Releases → Draft a new release** in this repository.
2. Set a tag like `my-app-v1.0.0` (matching a `releaseTagPrefix` in `data/apps.json`, or any new tag to auto-create a card!).
3. Drag & drop your `.apk` file and add short release notes.
4. Click **Publish release**.

**A7A Store updates automatically** by reading GitHub Releases via the public API — you don't even have to touch code or rebuild!

### Option 2 — Terminal (`gh` CLI)
```bash
gh release create my-app-v1.0.0 ./app-release.apk \
  -R mostafasheriiff/a7a-store \
  --title "My App v1.0.0" \
  --notes "First test build for friends!"
```

---

## Customizing App Cards (`data/apps.json`)

Edit `data/apps.json` directly on GitHub to:
- Remove the starter `isSample: true` template cards once you add real projects.
- Customize app icons (`icon` initials + `iconGradient`, or `iconUrl`), categories (`Apps`, `Games`, `Tools`, `Web`), channels (`STABLE`, `BETA`, `ALPHA`, `DEMO`), screenshots, package names, and SHA-256 checksums.
- Link an app to a separate public GitHub repo using `"githubRepo": "owner/repo"`, or group multiple releases in this repo using `"releaseTagPrefix": "my-app-"`.

---

## Local Preview

Since this is a zero-build static web app, any local static server works:

```bash
python -m http.server 8000
```

Then open `http://localhost:8000`.
