(function () {
  'use strict';

  const CACHE_KEY = 'a7a-store-releases-v1';
  const CACHE_TTL_MS = 5 * 60 * 1000;

  const state = {
    store: {
      name: 'A7A Store',
      shortTag: 'LAB & APK HUB',
      tagline: 'Early builds, Android APKs, and experimental projects — built to test with friends.',
      githubRepo: 'mostafasheriiff/a7a-store',
      githubUser: 'mostafasheriiff',
      autoDiscoverReleases: true,
      hideSamplesWhenRealAppsExist: false
    },
    apps: [],
    releasesByRepo: {},
    category: 'All',
    channel: 'All',
    sort: 'featured',
    query: '',
    lastSyncLabel: 'Loaded local catalog'
  };

  const els = {};

  function qs(id) {
    return document.getElementById(id);
  }

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return '—';
    const units = ['B', 'KB', 'MB', 'GB'];
    let i = 0;
    let val = bytes;
    while (val >= 1024 && i < units.length - 1) {
      val /= 1024;
      i++;
    }
    return `${val.toFixed(val >= 10 || i === 0 ? 1 : 2)} ${units[i]}`;
  }

  function formatNumber(n) {
    const num = Number(n) || 0;
    if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
    if (num >= 1000) return `${(num / 1000).toFixed(1)}K`;
    return String(num);
  }

  function relativeDate(dateStr) {
    if (!dateStr) return 'Recently';
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return dateStr;
    const diffDays = Math.floor((Date.now() - d.getTime()) / 86400000);
    if (diffDays <= 0) return 'Today';
    if (diffDays === 1) return 'Yesterday';
    if (diffDays < 30) return `${diffDays}d ago`;
    if (diffDays < 365) return `${Math.floor(diffDays / 30)}mo ago`;
    return d.toISOString().slice(0, 10);
  }

  function shortDate(dateStr) {
    if (!dateStr) return '—';
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return String(dateStr).slice(0, 10);
    return d.toISOString().slice(0, 10);
  }

  function renderSimpleMarkdown(md) {
    const escaped = escapeHtml(md || '');
    const lines = escaped.split(/\r?\n/);
    let html = '';
    let inList = false;

    for (const raw of lines) {
      const line = raw.trim();
      if (!line) {
        if (inList) { html += '</ul>'; inList = false; }
        continue;
      }
      const bullet = line.match(/^[-*]\s+(.*)$/);
      if (bullet) {
        if (!inList) { html += '<ul>'; inList = true; }
        html += `<li>${formatInlineMd(bullet[1])}</li>`;
      } else {
        if (inList) { html += '</ul>'; inList = false; }
        const heading = line.match(/^#{1,3}\s+(.*)$/);
        if (heading) {
          html += `<p><strong>${formatInlineMd(heading[1])}</strong></p>`;
        } else {
          html += `<p>${formatInlineMd(line)}</p>`;
        }
      }
    }
    if (inList) html += '</ul>';
    return html || '<p>No release notes provided.</p>';
  }

  function formatInlineMd(text) {
    return text
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/`(.+?)`/g, '<code>$1</code>');
  }

  function slugify(str) {
    return String(str || 'app')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'app';
  }

  function inferChannel(tag, name, explicit) {
    if (explicit) return String(explicit).toUpperCase();
    const s = `${tag || ''} ${name || ''}`.toLowerCase();
    if (s.includes('alpha')) return 'ALPHA';
    if (s.includes('beta') || s.includes('rc')) return 'BETA';
    if (s.includes('demo') || s.includes('web')) return 'DEMO';
    return 'STABLE';
  }

  function channelBadgeClass(channel) {
    const c = String(channel || '').toUpperCase();
    if (c === 'ALPHA') return 'badge-alpha';
    if (c === 'BETA') return 'badge-beta';
    if (c === 'DEMO' || c === 'WEB') return 'badge-demo';
    return 'badge-stable';
  }

  function showToast(message) {
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = message;
    els.toastContainer.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transition = 'opacity 0.2s ease';
      setTimeout(() => toast.remove(), 220);
    }, 2400);
  }

  async function copyText(text, label = 'Copied to clipboard') {
    try {
      await navigator.clipboard.writeText(text);
      showToast(label);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      showToast(label);
    }
  }

  function generateQrSvg(url) {
    if (typeof window.qrcode !== 'function') {
      return '<div style="color:#111;font-size:12px;">QR unavailable</div>';
    }
    try {
      const qr = window.qrcode(0, 'M');
      qr.addData(url);
      qr.make();
      return qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
    } catch {
      return '<div style="color:#111;font-size:12px;">QR error</div>';
    }
  }

  function getAppIconHtml(app, sizeClass = '') {
    const grad = Array.isArray(app.iconGradient) && app.iconGradient.length >= 2
      ? app.iconGradient
      : ['#00f5a0', '#00b4d8'];
    if (app.iconUrl) {
      return `<div class="app-icon ${sizeClass}"><img src="${escapeHtml(app.iconUrl)}" alt="${escapeHtml(app.name)} icon" /></div>`;
    }
    const initials = escapeHtml(app.icon || app.name.slice(0, 2).toUpperCase());
    return `<div class="app-icon ${sizeClass}" style="background:linear-gradient(135deg,${escapeHtml(grad[0])},${escapeHtml(grad[1])})">${initials}</div>`;
  }

  // GitHub Releases Fetching & Caching
  function loadReleaseCache() {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (Date.now() - parsed.ts > CACHE_TTL_MS) return null;
      return parsed.data;
    } catch {
      return null;
    }
  }

  function saveReleaseCache(data) {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), data }));
    } catch {
      // ignore storage quota errors
    }
  }

  async function fetchRepoReleases(repo) {
    if (!repo) return [];
    const res = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=50`, {
      headers: { Accept: 'application/vnd.github+json' }
    });
    if (!res.ok) {
      throw new Error(`GitHub API ${res.status}`);
    }
    const data = await res.json();
    return Array.isArray(data) ? data.filter((r) => !r.draft) : [];
  }

  function pickPrimaryApk(release) {
    const assets = Array.isArray(release.assets) ? release.assets : [];
    const apk = assets.find((a) => /\.apk$/i.test(a.name));
    return apk || assets[0] || null;
  }

  function mapReleaseToHistory(release) {
    const assets = Array.isArray(release.assets) ? release.assets : [];
    const apk = pickPrimaryApk(release);
    return {
      version: release.tag_name || release.name || 'Release',
      name: release.name || release.tag_name || 'Release',
      date: release.published_at || release.created_at || '',
      notes: release.body || 'No release notes provided.',
      url: release.html_url || '',
      downloadUrl: apk ? apk.browser_download_url : '',
      fileName: apk ? apk.name : '',
      sizeBytes: apk ? apk.size : 0,
      size: apk ? formatBytes(apk.size) : '—',
      downloads: assets.reduce((sum, a) => sum + (a.download_count || 0), 0),
      assets: assets.map((a) => ({
        name: a.name,
        url: a.browser_download_url,
        size: formatBytes(a.size),
        downloads: a.download_count || 0
      }))
    };
  }

  async function syncCatalog(forceRefresh = false) {
    els.refreshBtn.classList.add('spinning');
    try {
      const res = await fetch('./data/apps.json', { cache: 'no-store' });
      if (!res.ok) throw new Error('Could not load data/apps.json');
      const catalog = await res.json();
      state.store = { ...state.store, ...(catalog.store || {}) };
      const baseApps = Array.isArray(catalog.apps) ? catalog.apps.map((a) => ({ ...a })) : [];

      applyStoreMeta();

      const repos = new Set();
      if (state.store.githubRepo) repos.add(state.store.githubRepo);
      for (const app of baseApps) {
        if (app.githubRepo) repos.add(app.githubRepo);
      }

      let releasesMap = !forceRefresh ? loadReleaseCache() : null;
      let syncOk = true;
      let usedCache = Boolean(releasesMap);

      if (!releasesMap) {
        releasesMap = {};
        const results = await Promise.allSettled(
          Array.from(repos).map(async (repo) => {
            const rels = await fetchRepoReleases(repo);
            return [repo, rels];
          })
        );
        for (const r of results) {
          if (r.status === 'fulfilled') {
            releasesMap[r.value[0]] = r.value[1];
          } else {
            syncOk = false;
          }
        }
        if (syncOk) saveReleaseCache(releasesMap);
      }

      state.releasesByRepo = releasesMap;
      state.apps = mergeAppsWithReleases(baseApps, releasesMap);

      if (usedCache) {
        state.lastSyncLabel = 'Synced with GitHub Releases (cached)';
      } else if (syncOk) {
        const totalRel = Object.values(releasesMap).reduce((s, list) => s + list.length, 0);
        state.lastSyncLabel = totalRel > 0
          ? `Live · ${totalRel} GitHub release${totalRel === 1 ? '' : 's'} synced`
          : 'Live · Connected to GitHub Releases';
      } else {
        state.lastSyncLabel = 'Offline / rate-limited — showing catalog';
      }
    } catch (err) {
      console.error(err);
      state.lastSyncLabel = 'Could not sync releases';
      showToast('Failed to refresh catalog');
    } finally {
      els.syncStatusText.textContent = state.lastSyncLabel;
      els.refreshBtn.classList.remove('spinning');
      renderAll();
      handleHashRoute();
    }
  }

  function mergeAppsWithReleases(baseApps, releasesMap) {
    const usedReleaseKeys = new Set();
    const merged = baseApps.map((app) => {
      const repo = app.githubRepo || state.store.githubRepo;
      const repoReleases = Array.isArray(releasesMap[repo]) ? releasesMap[repo] : [];
      const prefix = (app.releaseTagPrefix || '').toLowerCase();

      let matched = [];
      if (app.githubRepo) {
        matched = repoReleases;
      } else if (prefix) {
        matched = repoReleases.filter((r) => (r.tag_name || '').toLowerCase().startsWith(prefix));
      }

      if (matched.length > 0) {
        matched.sort((a, b) => new Date(b.published_at || 0) - new Date(a.published_at || 0));
        matched.forEach((r) => usedReleaseKeys.add(`${repo}#${r.id}`));
        const history = matched.map(mapReleaseToHistory);
        const latest = history[0];
        const totalDownloads = history.reduce((sum, h) => sum + h.downloads, 0);

        return {
          ...app,
          isSample: false,
          hasLiveRelease: true,
          version: latest.version,
          size: latest.size !== '—' ? latest.size : app.size,
          updatedAt: latest.date || app.updatedAt,
          downloads: totalDownloads,
          downloadUrl: latest.downloadUrl || app.downloadUrl,
          releaseUrl: latest.url,
          fileName: latest.fileName,
          channel: app.channel || inferChannel(latest.version, latest.name),
          changelog: history
        };
      }

      return {
        ...app,
        hasLiveRelease: false,
        changelog: Array.isArray(app.changelog) ? app.changelog : []
      };
    });

    // Auto-discover any unmatched GitHub Releases from store.githubRepo
    if (state.store.autoDiscoverReleases && state.store.githubRepo) {
      const mainRepo = state.store.githubRepo;
      const allMain = Array.isArray(releasesMap[mainRepo]) ? releasesMap[mainRepo] : [];
      const unmatched = allMain.filter((r) => !usedReleaseKeys.has(`${mainRepo}#${r.id}`));

      const groups = new Map();
      for (const rel of unmatched) {
        // Group "myapp-v1.2.3" -> "myapp", else standalone by tag
        const tag = rel.tag_name || `release-${rel.id}`;
        const m = tag.match(/^([a-z0-9._-]+?)[-_]v?\d+(?:\.\d+)*.*$/i);
        const groupKey = m ? slugify(m[1]) : slugify(tag);
        if (!groups.has(groupKey)) groups.set(groupKey, []);
        groups.get(groupKey).push(rel);
      }

      for (const [slug, rels] of groups.entries()) {
        rels.sort((a, b) => new Date(b.published_at || 0) - new Date(a.published_at || 0));
        const history = rels.map(mapReleaseToHistory);
        const latest = history[0];
        const totalDownloads = history.reduce((sum, h) => sum + h.downloads, 0);
        const displayName = latest.name
          .replace(/\s*v?\d+(\.\d+)*([-.][a-z0-9]+)*$/i, '')
          .trim() || slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

        merged.unshift({
          id: slug,
          name: displayName,
          tagline: (latest.notes || '').replace(/[#*`>-]/g, '').trim().slice(0, 120) || 'Fresh release pulled directly from GitHub Releases.',
          description: latest.notes || 'Released via GitHub Releases on A7A Store.',
          category: latest.fileName && /\.apk$/i.test(latest.fileName) ? 'Apps' : 'Tools',
          channel: inferChannel(latest.version, latest.name),
          platform: latest.fileName && /\.apk$/i.test(latest.fileName) ? 'Android APK' : 'Release',
          minAndroid: 'Android 8.0+',
          packageName: `release.${mainRepo.split('/')[0]}.${slug}`,
          developer: state.store.githubUser || mainRepo.split('/')[0],
          version: latest.version,
          size: latest.size,
          updatedAt: latest.date,
          downloads: totalDownloads,
          featured: true,
          isSample: false,
          hasLiveRelease: true,
          icon: displayName.slice(0, 2).toUpperCase(),
          iconGradient: ['#00f5a0', '#00b4d8'],
          screenshots: ['./assets/previews/media-app.svg'],
          tags: ['Live', latest.fileName && /\.apk$/i.test(latest.fileName) ? 'APK' : 'Build'],
          sha256: 'See GitHub Release asset metadata',
          downloadUrl: latest.downloadUrl,
          releaseUrl: latest.url,
          fileName: latest.fileName,
          changelog: history
        });
      }
    }

    const hasRealApps = merged.some((a) => !a.isSample);
    if (hasRealApps && state.store.hideSamplesWhenRealAppsExist) {
      return merged.filter((a) => !a.isSample);
    }
    return merged;
  }

  function applyStoreMeta() {
    const repoUrl = `https://github.com/${state.store.githubRepo}`;
    els.brandName.textContent = state.store.name;
    els.brandTag.textContent = state.store.shortTag;
    els.storeTagline.textContent = state.store.tagline;
    els.heroGithubLink.href = repoUrl;
    els.footerGithubLink.href = repoUrl;
    els.footerBugLink.href = `${repoUrl}/issues/new/choose`;
    els.guideReleasesLink.href = `${repoUrl}/releases`;
    els.cliSnippet.textContent = `gh release create my-app-v1.0.0 ./app-release.apk -R ${state.store.githubRepo} --title "My App v1.0.0" --notes "First test build!"`;
  }

  function getFilteredApps() {
    const q = state.query.trim().toLowerCase();
    const list = state.apps.filter((app) => {
      if (state.category !== 'All' && app.category !== state.category) return false;
      if (state.channel !== 'All' && String(app.channel).toUpperCase() !== state.channel) return false;
      if (q) {
        const hay = [
          app.name,
          app.tagline,
          app.description,
          app.category,
          app.packageName,
          ...(app.tags || [])
        ].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (state.sort === 'newest') {
        return new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0);
      }
      if (state.sort === 'downloads') {
        return (b.downloads || 0) - (a.downloads || 0);
      }
      if (state.sort === 'name') {
        return a.name.localeCompare(b.name);
      }
      // featured: live first, then featured, then newest
      if (a.hasLiveRelease !== b.hasLiveRelease) return a.hasLiveRelease ? -1 : 1;
      if (Boolean(a.featured) !== Boolean(b.featured)) return a.featured ? -1 : 1;
      return new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0);
    });

    return list;
  }

  function renderAll() {
    const totalApps = state.apps.length;
    const totalBuilds = state.apps.reduce((s, a) => s + Math.max(1, (a.changelog || []).length), 0);
    const totalDownloads = state.apps.reduce((s, a) => s + (a.downloads || 0), 0);
    els.statApps.textContent = formatNumber(totalApps);
    els.statReleases.textContent = formatNumber(totalBuilds);
    els.statDownloads.textContent = formatNumber(totalDownloads);

    const onlySamples = state.apps.length > 0 && state.apps.every((a) => a.isSample);
    els.sampleBanner.hidden = !onlySamples;

    renderSpotlight();
    renderGrid();
  }

  function renderSpotlight() {
    const featured = state.apps.find((a) => a.hasLiveRelease) || state.apps.find((a) => a.featured) || state.apps[0];
    if (!featured) {
      els.featuredSpotlight.innerHTML = '';
      return;
    }
    const preview = (featured.screenshots && featured.screenshots[0]) || './assets/previews/media-app.svg';
    const badgeText = featured.hasLiveRelease ? 'LATEST RELEASE' : 'FEATURED TEMPLATE';
    const primaryLabel = featured.downloadUrl ? 'Download APK' : featured.webUrl ? 'Open Demo' : 'Preview Card';

    els.featuredSpotlight.innerHTML = `
      <div class="spotlight-card" role="button" tabindex="0" data-open-app="${escapeHtml(featured.id)}">
        <div class="spotlight-media">
          <img src="${escapeHtml(preview)}" alt="${escapeHtml(featured.name)} preview" />
          <span class="spotlight-overlay-badge">
            <span class="pulse-dot"></span>
            ${badgeText}
          </span>
        </div>
        <div class="spotlight-body">
          <div class="spotlight-head">
            ${getAppIconHtml(featured, 'app-icon-sm')}
            <div>
              <h2 class="spotlight-title">${escapeHtml(featured.name)}</h2>
              <div class="card-meta-sub">
                <span>${escapeHtml(featured.version)}</span>
                <span>·</span>
                <span>${escapeHtml(featured.size || '—')}</span>
                <span>·</span>
                <span>${escapeHtml(featured.category)}</span>
              </div>
            </div>
          </div>
          <p class="spotlight-tagline">${escapeHtml(featured.tagline)}</p>
          <div class="spotlight-foot">
            <span class="badge ${channelBadgeClass(featured.channel)}">${escapeHtml(featured.channel)}</span>
            <button type="button" class="btn btn-primary btn-sm" data-open-app="${escapeHtml(featured.id)}">${primaryLabel}</button>
          </div>
        </div>
      </div>
    `;
  }

  function renderGrid() {
    const filtered = getFilteredApps();
    const hasFilters = state.category !== 'All' || state.channel !== 'All' || state.query.trim() !== '';
    els.clearFiltersBtn.hidden = !hasFilters;
    els.resultCount.textContent = `Showing ${filtered.length} of ${state.apps.length} project${state.apps.length === 1 ? '' : 's'}`;

    if (filtered.length === 0) {
      els.appsGrid.innerHTML = '';
      els.emptyState.hidden = false;
      return;
    }

    els.emptyState.hidden = true;
    els.appsGrid.innerHTML = filtered.map((app) => {
      const preview = (app.screenshots && app.screenshots[0]) || './assets/previews/media-app.svg';
      const actionBtn = app.downloadUrl
        ? `<a href="${escapeHtml(app.downloadUrl)}" class="btn btn-primary btn-sm" data-stop-card target="_blank" rel="noopener noreferrer">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/></svg>
            Download
          </a>`
        : app.webUrl
          ? `<a href="${escapeHtml(app.webUrl)}" class="btn btn-primary btn-sm" data-stop-card target="_blank" rel="noopener noreferrer">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>
              Open
            </a>`
          : `<button type="button" class="btn btn-outline btn-sm grow" data-open-app="${escapeHtml(app.id)}">Preview Details</button>`;

      return `
        <article class="app-card" role="button" tabindex="0" data-open-app="${escapeHtml(app.id)}">
          <div class="card-head">
            ${getAppIconHtml(app)}
            <div class="card-title-wrap">
              <div class="card-title-row">
                <h3 class="card-title">${escapeHtml(app.name)}</h3>
                ${app.hasLiveRelease
                  ? '<span class="badge badge-live">LIVE</span>'
                  : app.isSample
                    ? '<span class="badge badge-sample">SAMPLE</span>'
                    : ''}
              </div>
              <div class="card-meta-sub">
                <span class="badge ${channelBadgeClass(app.channel)}">${escapeHtml(app.channel)}</span>
                <span>${escapeHtml(app.version)}</span>
              </div>
            </div>
          </div>

          <div class="card-preview">
            <img src="${escapeHtml(preview)}" alt="${escapeHtml(app.name)} screenshot" loading="lazy" />
          </div>

          <p class="card-tagline">${escapeHtml(app.tagline)}</p>

          <div class="card-specs">
            <span class="card-spec">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></svg>
              ${escapeHtml(app.size || '—')}
            </span>
            <span class="card-spec">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect width="14" height="20" x="5" y="2" rx="2"/><path d="M12 18h.01"/></svg>
              ${escapeHtml(app.minAndroid || 'Android')}
            </span>
            <span class="card-spec">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/></svg>
              ${formatNumber(app.downloads || 0)}
            </span>
            <span class="card-spec">${escapeHtml(relativeDate(app.updatedAt))}</span>
          </div>

          <div class="card-actions">
            ${actionBtn}
            <button type="button" class="btn btn-outline btn-sm" data-open-app="${escapeHtml(app.id)}">Details</button>
          </div>
        </article>
      `;
    }).join('');
  }

  function openAppModal(appId, updateHash = true) {
    const app = state.apps.find((a) => a.id === appId);
    if (!app) return;

    if (updateHash) {
      history.replaceState(null, '', `#app/${encodeURIComponent(app.id)}`);
    }

    const shareUrl = `${window.location.origin}${window.location.pathname}#app/${encodeURIComponent(app.id)}`;
    const qrTarget = app.downloadUrl || app.webUrl || shareUrl;
    const qrLabel = app.downloadUrl
      ? 'Scan to download APK'
      : app.webUrl
        ? 'Scan to open on phone'
        : 'Scan to share card';
    const bugUrl = `https://github.com/${state.store.githubRepo}/issues/new?template=bug-report.yml&title=${encodeURIComponent(`[Bug]: ${app.name} ${app.version}`)}`;
    const screenshots = Array.isArray(app.screenshots) && app.screenshots.length > 0
      ? app.screenshots
      : ['./assets/previews/media-app.svg'];

    const primaryCta = app.downloadUrl
      ? `<a href="${escapeHtml(app.downloadUrl)}" class="btn btn-primary" target="_blank" rel="noopener noreferrer">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/></svg>
          Download APK (${escapeHtml(app.size || 'Latest')})
        </a>`
      : app.webUrl
        ? `<a href="${escapeHtml(app.webUrl)}" class="btn btn-primary" target="_blank" rel="noopener noreferrer">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>
            Open Live Demo
          </a>`
        : `<button type="button" class="btn btn-outline" data-open-publish>Upload APK to activate</button>`;

    const releasesHtml = (app.changelog || []).length > 0
      ? app.changelog.map((rel) => `
          <div class="release-item">
            <div class="release-head">
              <span class="release-ver">${escapeHtml(rel.version)}</span>
              <span class="release-date">${escapeHtml(shortDate(rel.date))}${rel.size && rel.size !== '—' ? ` · ${escapeHtml(rel.size)}` : ''}</span>
            </div>
            <div class="release-notes">${renderSimpleMarkdown(rel.notes)}</div>
            ${Array.isArray(rel.assets) && rel.assets.length > 0
              ? `<div class="release-assets">
                  ${rel.assets.map((asset) => `
                    <a href="${escapeHtml(asset.url)}" class="btn btn-sm btn-outline" target="_blank" rel="noopener noreferrer">
                      ${escapeHtml(asset.name)} (${escapeHtml(asset.size)})
                    </a>
                  `).join('')}
                </div>`
              : ''}
          </div>
        `).join('')
      : '<p class="muted-text">No changelog entries yet.</p>';

    els.appModalContent.innerHTML = `
      <div class="detail-hero">
        <div class="detail-header">
          ${getAppIconHtml(app, 'app-icon-lg')}
          <div>
            <h2 id="modalAppTitle" class="detail-title">${escapeHtml(app.name)}</h2>
            <div class="detail-sub">
              <span class="badge ${channelBadgeClass(app.channel)}">${escapeHtml(app.channel)}</span>
              <span class="badge badge-sample">${escapeHtml(app.category)}</span>
              ${app.hasLiveRelease
                ? '<span class="badge badge-live">LIVE RELEASE</span>'
                : app.isSample
                  ? '<span class="badge badge-sample">TEMPLATE SAMPLE</span>'
                  : ''}
            </div>
            <div class="detail-dev">by <strong>${escapeHtml(app.developer || state.store.githubUser)}</strong> · Updated ${escapeHtml(relativeDate(app.updatedAt))}</div>
          </div>
        </div>

        <div class="detail-actions">
          ${primaryCta}
          <button type="button" class="btn btn-outline" id="modalShareBtn">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" x2="15.42" y1="13.51" y2="17.49"/><line x1="15.41" x2="8.59" y1="6.51" y2="10.49"/></svg>
            Share Link
          </button>
          <a href="${bugUrl}" class="btn btn-ghost" target="_blank" rel="noopener noreferrer">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m8 2 1.88 1.88"/><path d="M14.12 3.88 16 2"/><path d="M9 7.13v-1a3.003 3.003 0 1 1 6 0v1"/><path d="M12 20c-3.3 0-6-2.7-6-6v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3c0 3.3-2.7 6-6 6"/><path d="M12 20v-9"/></svg>
            Report Bug
          </a>
        </div>
      </div>

      <div class="detail-body">
        <div>
          <section class="detail-section">
            <h3>Preview</h3>
            <div class="screenshots-strip">
              ${screenshots.map((src, idx) => `
                <button type="button" class="screenshot-thumb" data-lightbox="${escapeHtml(src)}" aria-label="View screenshot ${idx + 1}">
                  <img src="${escapeHtml(src)}" alt="${escapeHtml(app.name)} screenshot ${idx + 1}" />
                </button>
              `).join('')}
            </div>
          </section>

          <section class="detail-section">
            <h3>About this build</h3>
            <p class="detail-description">${escapeHtml(app.description || app.tagline)}</p>
            ${(app.tags || []).length > 0
              ? `<div class="tags-row">${app.tags.map((t) => `<span class="tag-chip">#${escapeHtml(t)}</span>`).join('')}</div>`
              : ''}
          </section>

          <section class="detail-section">
            <h3>Release Info</h3>
            <div class="info-grid">
              <div class="info-tile">
                <div class="info-label">Version</div>
                <div class="info-val">${escapeHtml(app.version)}</div>
              </div>
              <div class="info-tile">
                <div class="info-label">Size</div>
                <div class="info-val">${escapeHtml(app.size || '—')}</div>
              </div>
              <div class="info-tile">
                <div class="info-label">Compatibility</div>
                <div class="info-val">${escapeHtml(app.minAndroid || 'Android')}</div>
              </div>
              <div class="info-tile">
                <div class="info-label">Downloads</div>
                <div class="info-val">${formatNumber(app.downloads || 0)}</div>
              </div>
              <div class="info-tile" style="grid-column: span 2;">
                <div class="info-label">Package ID</div>
                <div class="info-val" style="font-family:var(--font-mono);font-size:0.82rem;">${escapeHtml(app.packageName || '—')}</div>
              </div>
            </div>

            ${app.sha256 ? `
              <div class="hash-row">
                <span class="hash-val" title="${escapeHtml(app.sha256)}">SHA-256: ${escapeHtml(app.sha256)}</span>
                <button type="button" class="btn btn-sm btn-ghost" id="modalCopyHashBtn">Copy</button>
              </div>
            ` : ''}
          </section>

          <section class="detail-section">
            <h3>Changelog &amp; Versions</h3>
            <div class="release-list">${releasesHtml}</div>
          </section>
        </div>

        <aside>
          <div class="qr-card">
            <div class="qr-box">${generateQrSvg(qrTarget)}</div>
            <div class="qr-title">${qrLabel}</div>
            <p class="qr-caption">Point your Android camera here to open immediately.</p>
            <button type="button" class="btn btn-sm btn-outline" style="width:100%;" id="modalInstallGuideBtn">
              How to install APK?
            </button>
          </div>
        </aside>
      </div>
    `;

    openModal('appModalBackdrop');

    const shareBtn = qs('modalShareBtn');
    if (shareBtn) shareBtn.addEventListener('click', () => copyText(shareUrl, 'Share link copied!'));

    const hashBtn = qs('modalCopyHashBtn');
    if (hashBtn) hashBtn.addEventListener('click', () => copyText(app.sha256, 'SHA-256 copied!'));

    const installBtn = qs('modalInstallGuideBtn');
    if (installBtn) {
      installBtn.addEventListener('click', () => {
        closeModal('appModalBackdrop', false);
        openModal('installModalBackdrop');
      });
    }
  }

  function openModal(backdropId) {
    const el = qs(backdropId);
    if (!el) return;
    el.hidden = false;
    document.body.style.overflow = 'hidden';
  }

  function closeModal(backdropId, clearHash = true) {
    const el = qs(backdropId);
    if (!el) return;
    el.hidden = true;
    const anyOpen = document.querySelector('.modal-backdrop:not([hidden])');
    if (!anyOpen) document.body.style.overflow = '';
    if (clearHash && backdropId === 'appModalBackdrop' && window.location.hash.startsWith('#app/')) {
      history.replaceState(null, '', '#/');
    }
  }

  function handleHashRoute() {
    const hash = window.location.hash || '';
    if (hash.startsWith('#app/')) {
      const id = decodeURIComponent(hash.slice(5));
      if (state.apps.some((a) => a.id === id)) {
        openAppModal(id, false);
      }
    }
  }

  function resetFilters() {
    state.category = 'All';
    state.channel = 'All';
    state.query = '';
    els.searchInput.value = '';
    els.mobileSearchInput.value = '';
    els.channelFilter.value = 'All';
    els.categoryPills.querySelectorAll('.pill').forEach((p) => {
      const active = p.dataset.category === 'All';
      p.classList.toggle('active', active);
      p.setAttribute('aria-selected', String(active));
    });
    renderGrid();
  }

  function bindEvents() {
    // Search inputs synced
    const onSearch = (val) => {
      state.query = val;
      if (els.searchInput.value !== val) els.searchInput.value = val;
      if (els.mobileSearchInput.value !== val) els.mobileSearchInput.value = val;
      renderGrid();
    };
    els.searchInput.addEventListener('input', (e) => onSearch(e.target.value));
    els.mobileSearchInput.addEventListener('input', (e) => onSearch(e.target.value));

    // Category pills
    els.categoryPills.addEventListener('click', (e) => {
      const pill = e.target.closest('.pill');
      if (!pill) return;
      state.category = pill.dataset.category;
      els.categoryPills.querySelectorAll('.pill').forEach((p) => {
        const active = p === pill;
        p.classList.toggle('active', active);
        p.setAttribute('aria-selected', String(active));
      });
      renderGrid();
    });

    els.channelFilter.addEventListener('change', (e) => {
      state.channel = e.target.value;
      renderGrid();
    });

    els.sortSelect.addEventListener('change', (e) => {
      state.sort = e.target.value;
      renderGrid();
    });

    els.clearFiltersBtn.addEventListener('click', resetFilters);
    els.emptyResetBtn.addEventListener('click', resetFilters);

    // Theme toggle
    els.themeToggleBtn.addEventListener('click', () => {
      const cur = document.documentElement.getAttribute('data-theme');
      const next = cur === 'light' ? 'dark' : 'light';
      document.documentElement.setAttribute('data-theme', next);
      try { localStorage.setItem('a7a-theme', next); } catch {}
    });

    // Manual sync refresh
    els.refreshBtn.addEventListener('click', () => {
      localStorage.removeItem(CACHE_KEY);
      syncCatalog(true).then(() => showToast('Synced with GitHub Releases'));
    });

    // Guide modals
    const openInstall = () => openModal('installModalBackdrop');
    const openPublish = () => openModal('publishModalBackdrop');
    els.installGuideBtn.addEventListener('click', openInstall);
    els.footerInstallBtn.addEventListener('click', openInstall);
    els.publishGuideBtn.addEventListener('click', openPublish);
    els.bannerPublishBtn.addEventListener('click', openPublish);
    els.footerReleaseBtn.addEventListener('click', openPublish);

    // Delegated clicks
    document.addEventListener('click', (e) => {
      if (e.target.closest('[data-stop-card]')) return;

      const closeBtn = e.target.closest('[data-close-modal]');
      if (closeBtn) {
        closeModal(closeBtn.dataset.closeModal);
        return;
      }

      if (e.target.classList && e.target.classList.contains('modal-backdrop')) {
        closeModal(e.target.id);
        return;
      }

      const copyBtn = e.target.closest('[data-copy-target]');
      if (copyBtn) {
        const target = qs(copyBtn.dataset.copyTarget);
        if (target) copyText(target.textContent, 'Command copied!');
        return;
      }

      const lbBtn = e.target.closest('[data-lightbox]');
      if (lbBtn) {
        els.lightboxImg.src = lbBtn.dataset.lightbox;
        openModal('lightboxBackdrop');
        return;
      }

      if (e.target.closest('[data-open-publish]')) {
        closeModal('appModalBackdrop', false);
        openModal('publishModalBackdrop');
        return;
      }

      const appTrigger = e.target.closest('[data-open-app]');
      if (appTrigger) {
        openAppModal(appTrigger.dataset.openApp);
      }
    });

    // Keyboard support
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        ['lightboxBackdrop', 'publishModalBackdrop', 'installModalBackdrop', 'appModalBackdrop'].forEach((id) => {
          if (!qs(id).hidden) closeModal(id);
        });
        return;
      }
      if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) {
        e.preventDefault();
        if (window.innerWidth <= 760) {
          els.mobileSearchInput.focus();
        } else {
          els.searchInput.focus();
        }
        return;
      }
      if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-open-app]')) {
        e.preventDefault();
        openAppModal(e.target.dataset.openApp);
      }
    });

    window.addEventListener('hashchange', handleHashRoute);
  }

  function registerServiceWorker() {
    if ('serviceWorker' in navigator && window.location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }

  function init() {
    [
      'brandName', 'brandTag', 'storeTagline', 'syncStatusText',
      'heroGithubLink', 'footerGithubLink', 'footerBugLink', 'guideReleasesLink',
      'cliSnippet', 'searchInput', 'mobileSearchInput', 'categoryPills',
      'channelFilter', 'sortSelect', 'resultCount', 'clearFiltersBtn',
      'emptyResetBtn', 'appsGrid', 'emptyState', 'featuredSpotlight',
      'sampleBanner', 'statApps', 'statReleases', 'statDownloads',
      'installGuideBtn', 'publishGuideBtn', 'bannerPublishBtn',
      'footerInstallBtn', 'footerReleaseBtn', 'refreshBtn', 'themeToggleBtn',
      'appModalContent', 'lightboxImg', 'toastContainer'
    ].forEach((id) => { els[id] = qs(id); });

    bindEvents();
    registerServiceWorker();
    syncCatalog(false);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
