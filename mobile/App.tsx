import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable,
  ScrollView, Share, StyleSheet, Text, TextInput, View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { isTrustedNavigation, normalizeDeploymentUrl, parseBridgeMessage } from './src/security';

const URL_KEY = '@blockc/deployment-url/v1';
const LOAD_TIMEOUT_MS = 30_000;
const bridgeScript = `
  window.BlockCNative = Object.freeze({
    platform: 'ios', version: 1,
    postMessage: function(message) {
      window.ReactNativeWebView.postMessage(JSON.stringify(message));
    }
  });
  window.dispatchEvent(new CustomEvent('blockc:native-ready'));
  true;
`;

function Action({ label, onPress, secondary = false, disabled = false }: {
  label: string; onPress: () => void; secondary?: boolean; disabled?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label}
    disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.button, secondary && styles.secondary, (pressed || disabled) && { opacity: 0.6 }]}>
    <Text style={[styles.buttonText, secondary && styles.secondaryText]}>{label}</Text>
  </Pressable>;
}

function Shell() {
  const [hydrated, setHydrated] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [settings, setSettings] = useState(false);
  const [saving, setSaving] = useState(false);
  const [setupError, setSetupError] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState('웹 편집기에 연결합니다.');
  const web = useRef<WebView<object>>(null);
  const sharing = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const currentUrl = useRef<string | null>(null);
  currentUrl.current = url;

  const clearTimer = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }, []);
  const beginLoad = useCallback(() => {
    clearTimer();
    setLoading(true);
    timer.current = setTimeout(() => {
      setError('연결 시간이 초과되었습니다. 인터넷과 배포 주소를 확인하세요.');
      setLoading(false);
      web.current?.stopLoading();
    }, LOAD_TIMEOUT_MS);
  }, [clearTimer]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const stored = await AsyncStorage.getItem(URL_KEY);
        const candidate = stored || process.env.EXPO_PUBLIC_BLOCKC_URL || '';
        if (candidate) {
          try {
            const valid = normalizeDeploymentUrl(candidate);
            if (active) { setUrl(valid); setDraft(valid); }
          } catch {
            if (active) { setDraft(candidate); setSetupError('저장된 주소를 사용할 수 없습니다. 실제 HTTPS 배포 주소를 입력하세요.'); }
          }
        }
      } catch {
        if (active) setSetupError('주소 저장소를 읽지 못했습니다. 주소를 다시 설정하세요.');
      } finally { if (active) setHydrated(true); }
    })();
    return () => { active = false; clearTimer(); };
  }, [clearTimer]);

  useEffect(() => {
    if (url && !settings) beginLoad();
    return clearTimer;
  }, [url, settings, attempt, beginLoad, clearTimer]);

  async function connect() {
    setSaving(true); setSetupError('');
    try {
      const valid = normalizeDeploymentUrl(draft);
      await AsyncStorage.setItem(URL_KEY, valid);
      setUrl(valid); setDraft(valid); setSettings(false); setError('');
      setStatus('웹 편집기에 연결합니다.'); setAttempt(value => value + 1);
    } catch (cause) {
      setSetupError(cause instanceof Error ? cause.message : '주소를 저장하지 못했습니다.');
    } finally { setSaving(false); }
  }

  function notifyWeb(payload: Record<string, string>) {
    const serialized = JSON.stringify(payload).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
    // Only validated status metadata enters JS, never the exported source code.
    web.current?.injectJavaScript(`window.dispatchEvent(new CustomEvent('blockc:native-status', {detail:${serialized}}));true;`);
  }

  async function onMessage(event: WebViewMessageEvent) {
    const trustedUrl = currentUrl.current;
    if (!trustedUrl || !isTrustedNavigation(event.nativeEvent.url, trustedUrl)) return;
    let folder: Directory | undefined;
    let ownsShare = false;
    try {
      const message = parseBridgeMessage(event.nativeEvent.data);
      if (!message) return;
      if (message.type === 'blockc:status') {
        setStatus(message.message || message.status || '웹 편집기 준비 완료');
        return;
      }
      if (sharing.current) {
        notifyWeb({ type: 'blockc:status', status: 'busy', message: '다른 파일을 공유 중입니다.' });
        return;
      }
      sharing.current = true; ownsShare = true;
      setStatus('소스 파일 공유 창을 여는 중…');
      if (await Sharing.isAvailableAsync()) {
        folder = new Directory(Paths.cache, `blockc-export-${Date.now()}-${Math.random().toString(36).slice(2)}`);
        folder.create();
        const file = new File(folder, message.filename);
        file.create();
        await file.write(message.content);
        // Do not force a MIME/UTI that could rename .c or .js to .txt on iOS.
        await Sharing.shareAsync(file.uri, { dialogTitle: message.filename });
      } else {
        await Share.share({ title: message.filename, message: message.content });
      }
      if (currentUrl.current !== trustedUrl) return;
      setStatus('공유 창을 닫았습니다. 저장 여부는 선택한 앱에서 확인하세요.');
      notifyWeb({ type: 'blockc:status', status: 'share-closed', filename: message.filename });
    } catch (cause) {
      if (currentUrl.current !== trustedUrl) return;
      const detail = cause instanceof Error ? cause.message : '파일 공유를 완료하지 못했습니다.';
      setStatus(detail);
      Alert.alert('내보내기 오류', detail);
      notifyWeb({ type: 'blockc:status', status: 'error', message: detail });
    } finally {
      if (ownsShare) sharing.current = false;
      try { if (folder?.exists) folder.delete(); } catch { /* cache is managed by iOS */ }
    }
  }

  if (!hydrated) return <View style={styles.center}><ActivityIndicator color="#39d8ef" /><Text style={styles.muted}>설정을 불러오는 중…</Text></View>;

  if (!url || settings) return <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <ScrollView contentContainerStyle={styles.setup} keyboardShouldPersistTaps="handled">
      <Text style={styles.wordmark}>Block<Text style={styles.cyan}>C</Text></Text>
      <Text style={styles.eyebrow}>블록에서 C 코드까지</Text>
      <View style={styles.card}>
        <Text style={styles.title}>웹 편집기 연결</Text>
        <Text style={styles.body}>배포된 BlockC 웹 주소를 입력하세요. 프로젝트 편집과 실행은 웹에서, 소스 파일 저장은 iPhone 공유 메뉴에서 진행합니다.</Text>
        <Text style={styles.label}>HTTPS 배포 주소</Text>
        <TextInput accessibilityLabel="BlockC HTTPS 배포 주소" value={draft} onChangeText={setDraft}
          autoCapitalize="none" autoCorrect={false} keyboardType="url" textContentType="URL"
          placeholder="https://your-blockc.example.com" placeholderTextColor="#6b819a"
          style={styles.input} returnKeyType="go" onSubmitEditing={() => { if (!saving) void connect(); }} />
        <Text style={styles.hint}>localhost · HTTP · IP 주소는 지원하지 않습니다. 입력한 서버를 신뢰할 수 있는지 확인하세요.</Text>
        {!!setupError && <Text accessibilityRole="alert" style={styles.error}>{setupError}</Text>}
        <Action label={saving ? '저장 중…' : '저장하고 연결'} onPress={() => void connect()} disabled={saving} />
        {!!url && <Action label="취소 · 편집기로 돌아가기" secondary onPress={() => setSettings(false)} />}
      </View>
      <Text style={styles.footer}>URL은 이 기기에만 저장됩니다. 앱 삭제 시 초기화됩니다.</Text>
    </ScrollView>
  </KeyboardAvoidingView>;

  const origin = new URL(url).origin;
  return <View style={styles.flex}>
    <View style={styles.toolbar}>
      <View style={styles.flex}><Text style={styles.smallBrand}>Block<Text style={styles.cyan}>C</Text></Text><Text numberOfLines={1} style={styles.host}>{new URL(url).host}</Text></View>
      <Pressable accessibilityRole="button" accessibilityLabel="웹 편집기 다시 불러오기" onPress={() => { setError(''); setAttempt(value => value + 1); }} style={styles.toolButton}><Text style={styles.cyan}>새로고침</Text></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="배포 주소 설정" onPress={() => { setDraft(url); setSetupError(''); setSettings(true); }} style={styles.toolButton}><Text style={styles.cyan}>설정</Text></Pressable>
    </View>
    <View style={styles.flex}>
      {!error && <WebView<object> ref={web} key={`${url}:${attempt}`} source={{ uri: url }} style={styles.webview}
        // '*' prevents WebView's automatic external Linking handoff. The callback
        // below strictly rejects every scheme/origin except the configured HTTPS origin.
        originWhitelist={['*']}
        onShouldStartLoadWithRequest={request => {
          if (isTrustedNavigation(request.url, url)) return true;
          setStatus('외부 주소 이동을 차단했습니다. 브라우저에서 직접 열어 주세요.');
          return false;
        }}
        onNavigationStateChange={state => {
          if (state.url && !isTrustedNavigation(state.url, url)) {
            web.current?.stopLoading(); clearTimer(); setLoading(false);
            setError(`허용하지 않은 주소로 이동했습니다. 허용 출처: ${origin}`);
          }
        }}
        javaScriptEnabled domStorageEnabled mixedContentMode="never"
        allowFileAccess={false} allowFileAccessFromFileURLs={false} allowUniversalAccessFromFileURLs={false}
        javaScriptCanOpenWindowsAutomatically={false} setSupportMultipleWindows={false}
        sharedCookiesEnabled={false} thirdPartyCookiesEnabled={false}
        allowsInlineMediaPlayback={false} mediaPlaybackRequiresUserAction
        injectedJavaScript={bridgeScript} injectedJavaScriptForMainFrameOnly
        onMessage={event => { void onMessage(event); }}
        onLoadStart={beginLoad}
        onLoadEnd={() => { clearTimer(); setLoading(false); }}
        onError={event => { clearTimer(); setLoading(false); setError(event.nativeEvent.description || '웹 편집기를 열지 못했습니다.'); }}
        onHttpError={event => { if (isTrustedNavigation(event.nativeEvent.url, url)) { clearTimer(); setLoading(false); setError(`서버 응답 오류 (${event.nativeEvent.statusCode}). 배포 서버를 확인하세요.`); } }}
        onContentProcessDidTerminate={() => { clearTimer(); setLoading(false); setError('웹 화면이 종료되었습니다. 다시 연결하세요.'); }}
      />}
      {loading && !error && <View style={styles.loading} pointerEvents="none"><ActivityIndicator color="#39d8ef" /><Text style={styles.muted}>BlockC에 연결하는 중…</Text></View>}
      {!!error && <View style={styles.errorPage}><Text style={styles.title}>연결을 확인해 주세요</Text><Text style={styles.error}>{error}</Text><Text style={styles.body}>인터넷 연결과 HTTPS 서버 인증서를 확인한 후 다시 시도하세요.</Text><Action label="다시 시도" onPress={() => { setError(''); setAttempt(value => value + 1); }} /><Action label="배포 주소 변경" secondary onPress={() => setSettings(true)} /></View>}
    </View>
    <Text accessibilityLiveRegion="polite" numberOfLines={2} style={styles.status}>{status}</Text>
  </View>;
}

export default function App() {
  return <SafeAreaProvider><SafeAreaView style={styles.safe} edges={['top', 'bottom']}><StatusBar style="light" /><Shell /></SafeAreaView></SafeAreaProvider>;
}

const styles = StyleSheet.create({
  flex: { flex: 1 }, safe: { flex: 1, backgroundColor: '#081525' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 16 },
  setup: { flexGrow: 1, justifyContent: 'center', padding: 24, gap: 12, maxWidth: 680, width: '100%', alignSelf: 'center' },
  wordmark: { color: '#f1f7ff', fontSize: 46, fontWeight: '800', letterSpacing: -2 },
  cyan: { color: '#39d8ef' }, eyebrow: { color: '#9cb3c9', fontSize: 15, marginBottom: 20 },
  card: { backgroundColor: '#102239', borderWidth: 1, borderColor: '#24425e', borderRadius: 20, padding: 22, gap: 16 },
  title: { color: '#f1f7ff', fontSize: 23, fontWeight: '700' }, body: { color: '#b2c4d6', fontSize: 15, lineHeight: 24 },
  label: { color: '#e0efff', fontSize: 13, fontWeight: '600' },
  input: { color: '#f1f7ff', backgroundColor: '#081525', borderRadius: 10, borderWidth: 1, borderColor: '#3d6987', padding: 14, fontSize: 16 },
  hint: { color: '#8ca3bb', fontSize: 12, lineHeight: 19 }, footer: { color: '#8098b2', fontSize: 12, lineHeight: 20, marginTop: 10 },
  button: { backgroundColor: '#39d8ef', paddingHorizontal: 16, paddingVertical: 15, borderRadius: 10, alignItems: 'center' },
  buttonText: { color: '#081525', fontWeight: '700', fontSize: 15 }, secondary: { backgroundColor: '#19334e' }, secondaryText: { color: '#c5e9fa' },
  muted: { color: '#a6bfd5', marginTop: 12 }, error: { color: '#ffb3b8', fontSize: 14, lineHeight: 22 },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#223b54' },
  smallBrand: { color: '#f1f7ff', fontSize: 20, fontWeight: '800' }, host: { color: '#89a7c1', fontSize: 11, marginTop: 3 },
  toolButton: { padding: 10 }, webview: { flex: 1, backgroundColor: '#081525' },
  loading: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#081525e8', justifyContent: 'center', alignItems: 'center' },
  errorPage: { flex: 1, justifyContent: 'center', padding: 28, gap: 18 },
  status: { color: '#90acc4', backgroundColor: '#0d1d30', fontSize: 11, padding: 10, lineHeight: 17 },
});
