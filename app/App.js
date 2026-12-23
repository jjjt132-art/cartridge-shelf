import { useEffect, useRef, useState } from 'react';
import { AppState, BackHandler, Linking, Platform, StyleSheet } from 'react-native';
import { File, Paths } from 'expo-file-system';
import { NavigationBar } from 'expo-navigation-bar';
import * as ScreenOrientation from 'expo-screen-orientation';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import bundledHtml, { PAGE_VERSION, TV_APP } from './page';
import { gamesRepo } from './shelf.config.json';
import { createUpdates } from './updates';

// Saves and added games are stored under this address. Changing it loses them.
const HOME = 'https://cartridge-shelf.local/';
const START_LIMIT = 15000;  // a downloaded page that hasn't started by then is dropped
const CHECK_EVERY = 10 * 60 * 1000;
const { OrientationLock } = ScreenOrientation;
// On a TV the page switches to its remote-control layout
const TV = TV_APP || Platform.isTV;
const source = page => ({ html: TV ? page.html.replace('<head>', '<head><script>window.SHELF_TV = 1</script>') : page.html, baseUrl: HOME });

const file = name => new File(Paths.document, name);
const updates = createUpdates({
  repo: gamesRepo,
  bundled: { html: bundledHtml, version: PAGE_VERSION },
  read: name => { const f = file(name); return f.exists ? f.textSync() : ''; },
  write: (name, text) => { const f = file(name); if (!f.exists) f.create(); f.writeSync(text); },
  remove: name => { const f = file(name); if (f.exists) f.delete(); },
  get: async url => { const r = await fetch(url); if (!r.ok) throw new Error(`${r.status} for ${url}`); return r.text(); },
});

export default function App() {
  const web = useRef(null);
  const next = useRef(null);       // a downloaded page waiting to be shown
  const started = useRef(false);
  const lastCheck = useRef(0);
  const [playing, setPlaying] = useState(false);
  const [view, setView] = useState(() => { const page = updates.current(); return { page, key: 0, source: source(page) }; });

  const call = name => web.current?.injectJavaScript(`window.${name} && window.${name}(); true;`);
  const show = page => { started.current = false; setPlaying(false); setView(v => ({ page, key: v.key + 1, source: source(page) })); };
  // Remote buttons only reach the page while it has the focus
  const focus = () => { if (TV) web.current?.requestFocus(); };

  useEffect(() => {
    if (TV) return;
    ScreenOrientation.lockAsync(playing ? OrientationLock.LANDSCAPE : OrientationLock.PORTRAIT_UP).catch(() => {});
  }, [playing]);

  // Look for a newer page when the app opens or comes back
  useEffect(() => {
    const check = async () => {
      if (Date.now() - lastCheck.current < CHECK_EVERY) return;
      lastCheck.current = Date.now();
      try {
        const page = await updates.check(next.current || view.page);
        if (page) { next.current = page; call('appUpdate'); }
      } catch (e) { lastCheck.current = 0; }  // offline: try again next time
    };
    check();
    const back = BackHandler.addEventListener('hardwareBackPress', () => { call('appBack'); return true; });
    const state = AppState.addEventListener('change', s => { if (s === 'background') call('appPause'); if (s === 'active') { focus(); check(); } });
    return () => { back.remove(); state.remove(); };
  }, [view.page]);

  // Go back to the page in the app if a downloaded one never starts
  useEffect(() => {
    if (!view.page.downloaded) return;
    const t = setTimeout(() => {
      if (started.current || AppState.currentState !== 'active') return;
      next.current = null;
      show(updates.reject(view.page));
    }, START_LIMIT);
    return () => clearTimeout(t);
  }, [view.key]);

  const onMessage = ({ nativeEvent: { data } }) => {
    if (data === 'ready') { started.current = true; focus(); if (next.current) call('appUpdate'); }
    else if (data === 'update' && next.current) { const page = next.current; next.current = null; show(page); }
    else if (data === 'play') setPlaying(true);
    else if (data === 'shelf') setPlaying(false);
    else if (data === 'exit') BackHandler.exitApp();
  };

  // Only the shelf itself opens in the app; links go to the phone's browser
  const onRequest = ({ url }) => {
    if (url.startsWith(HOME) || /^(about|data|blob):/.test(url)) return true;
    Linking.openURL(url).catch(() => {});
    return false;
  };

  return (
    <SafeAreaProvider style={styles.fill}>
      <StatusBar style="light" hidden={TV || playing} />
      {!TV && <NavigationBar style="light" hidden={playing} />}
      <SafeAreaView style={styles.fill}>
        <WebView
          key={view.key}
          ref={web}
          source={view.source}
          style={styles.fill}
          originWhitelist={['*']}
          onMessage={onMessage}
          onLoadEnd={focus}
          onShouldStartLoadWithRequest={onRequest}
          onRenderProcessGone={() => show(view.page)}  // Android closed the web view to free memory
          mediaPlaybackRequiresUserAction={false}
          setSupportMultipleWindows={false}
          setBuiltInZoomControls={false}
          overScrollMode="never"
          textZoom={100}
        />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1, backgroundColor: '#17142a' } });
