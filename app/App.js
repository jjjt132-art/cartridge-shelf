import { useEffect, useRef, useState } from 'react';
import { AppState, BackHandler, Linking, StyleSheet } from 'react-native';
import { NavigationBar } from 'expo-navigation-bar';
import * as ScreenOrientation from 'expo-screen-orientation';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import html from './page';

// Saves and added games are stored under this address. Changing it loses them.
const HOME = 'https://cartridge-shelf.local/';
const SOURCE = { html, baseUrl: HOME };
const { OrientationLock } = ScreenOrientation;

export default function App() {
  const web = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    ScreenOrientation.lockAsync(playing ? OrientationLock.LANDSCAPE : OrientationLock.PORTRAIT_UP).catch(() => {});
  }, [playing]);

  useEffect(() => {
    const call = name => web.current?.injectJavaScript(`window.${name} && window.${name}(); true;`);
    const back = BackHandler.addEventListener('hardwareBackPress', () => { call('appBack'); return true; });
    const state = AppState.addEventListener('change', next => { if (next === 'background') call('appPause'); });
    return () => { back.remove(); state.remove(); };
  }, []);

  const onMessage = ({ nativeEvent: { data } }) => {
    if (data === 'play') setPlaying(true);
    else if (data === 'shelf') setPlaying(false);
    else if (data === 'exit') BackHandler.exitApp();
  };

  // Only the shelf itself opens in the app; links go to the phone's browser
  const onRequest = ({ url }) => {
    if (url.startsWith(HOME) || /^(about|data|blob):/.test(url)) return true;
    Linking.openURL(url).catch(() => {});
    return false;
  };

  // Android can close the web view when memory runs low
  const restart = () => { setPlaying(false); setAttempt(n => n + 1); };

  return (
    <SafeAreaProvider style={styles.fill}>
      <StatusBar style="light" hidden={playing} />
      <NavigationBar style="light" hidden={playing} />
      <SafeAreaView style={styles.fill}>
        <WebView
          key={attempt}
          ref={web}
          source={SOURCE}
          style={styles.fill}
          originWhitelist={['*']}
          onMessage={onMessage}
          onShouldStartLoadWithRequest={onRequest}
          onRenderProcessGone={restart}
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
