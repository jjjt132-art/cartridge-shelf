// Over-the-air updates for the shelf page.
// The app ships with a copy of the page. When the repo has a newer one, it is
// downloaded, kept on the phone and used from then on. A page that fails to
// start is dropped, and that version is not tried again.
//
// page.txt  the downloaded page, with its version number on the first line
// bad.txt   the version that failed to start
export const GAMES_MARK = "const GAME_REPO = '';";

export function createUpdates({ repo, bundled, read, write, remove, get }) {
  const base = `https://raw.githubusercontent.com/${repo}/HEAD/`;
  const whole = html => html.trimEnd().endsWith('</html>');

  // The page to open with
  function current() {
    try {
      const saved = read('page.txt');
      if (saved) {
        const cut = saved.indexOf('\n'), version = +saved.slice(0, cut), html = saved.slice(cut + 1);
        if (version > bundled.version && whole(html)) return { version, html, downloaded: true };
        remove('page.txt');  // older than the page in a newly installed app, or cut short
      }
    } catch (e) {}
    return { ...bundled, downloaded: false };
  }

  // Resolves to a newer page once it is safely on the phone, or null
  async function check(now) {
    if (!repo) return null;
    const { page, length } = JSON.parse(await get(`${base}version.json?t=${Date.now()}`));
    let bad = 0;
    try { bad = +read('bad.txt') || 0; } catch (e) {}
    if (!(page > now.version) || page === bad) return null;
    const raw = await get(`${base}index.html?v=${page}`);
    // GitHub can serve the old page for a few minutes after a change
    if (raw.length !== length || !whole(raw) || raw.split(GAMES_MARK).length !== 2
      || !raw.includes(`const PAGE_VERSION = ${page};`)) return null;
    const html = raw.replace(GAMES_MARK, `const GAME_REPO = '${repo}';`);
    write('page.txt', `${page}\n${html}`);
    return { version: page, html, downloaded: true };
  }

  // The downloaded page did not start: go back to the one in the app
  function reject(page) {
    try { write('bad.txt', String(page.version)); } catch (e) {}
    try { remove('page.txt'); } catch (e) {}
    return { ...bundled, downloaded: false };
  }

  return { current, check, reject };
}
