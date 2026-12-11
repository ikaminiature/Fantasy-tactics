export const VERSION = '0.04.1';

export function isNewerVersion(latest, current = VERSION) {
  if (typeof latest !== 'string' || !/^\d+\.\d+(?:\.\d+)?$/.test(latest)) return false;
  const remote = latest.split('.').map(Number);
  const local = current.split('.').map(Number);
  for (let i = 0; i < Math.max(remote.length, local.length); i++) {
    const difference = (remote[i] ?? 0) - (local[i] ?? 0);
    if (difference !== 0) return difference > 0;
  }
  return false;
}

export function updateUrl(page, stamp) {
  const url = new URL(page);
  url.searchParams.set('_refresh', stamp);
  return url;
}

export function watchVersion({ button, notice }) {
  let pending;

  function check() {
    if (pending) return pending;
    const manifest = new URL('../version.json', import.meta.url);
    manifest.searchParams.set('_check', Date.now());

    pending = (async () => {
      try {
        const response = await fetch(manifest, { cache: 'no-store' });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const { version } = await response.json();
        if (!isNewerVersion(version)) return;
        notice.textContent = `Ver.${version} が利用できます。「更新」で読み込みます。`;
        notice.hidden = false;
        button.dataset.available = '';
      } catch {
        // An offline check must not interrupt the running game.
      } finally {
        pending = undefined;
      }
    })();
    return pending;
  }

  button.addEventListener('click', () => {
    if (window.confirm('最新版を読み込みます。現在の対局は開始時の状態に戻ります。')) {
      // Navigate with a fresh HTML URL and leave all persistent storage intact.
      location.replace(updateUrl(location.href, Date.now()));
    }
  });
  window.addEventListener('pageshow', check);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') check();
  });
  check();
}
