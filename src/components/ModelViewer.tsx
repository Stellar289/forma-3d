import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';
import * as FileSystem from 'expo-file-system';
import { exists, readBase64 } from '../lib/files';
import { C, F } from '../theme';

// Interactive GLB viewer: Google's <model-viewer> inside a transparent WebView.
// Local files are streamed in as base64 chunks so there are no CORS or file:// problems.

const HTML = `<!doctype html><html><head>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<script type="module" src="https://cdn.jsdelivr.net/npm/@google/model-viewer@4.0.0/dist/model-viewer.min.js"></script>
<style>
html,body{margin:0;height:100%;background:transparent;overflow:hidden;-webkit-tap-highlight-color:transparent}
model-viewer{width:100%;height:100%;background:transparent;--poster-color:transparent;--progress-bar-height:0px}
model-viewer::part(default-progress-bar){display:none}
</style></head><body>
<model-viewer id="mv" camera-controls touch-action="none" auto-rotate auto-rotate-delay="1200" rotation-per-second="16deg"
 shadow-intensity="1.15" shadow-softness="0.85" exposure="1.05" tone-mapping="aces" environment-image="neutral"
 interaction-prompt="none" autoplay camera-orbit="25deg 75deg auto"></model-viewer>
<script>
var mv=document.getElementById('mv');
function send(o){try{window.ReactNativeWebView.postMessage(JSON.stringify(o))}catch(e){}}
var lastUrl=null;
mv.addEventListener('progress',function(e){send({t:'progress',v:e.detail.totalProgress})});
mv.addEventListener('load',function(){send({t:'load',anims:mv.availableAnimations||[]})});
mv.addEventListener('error',function(e){send({t:'error',msg:String((e.detail&&e.detail.type)||'error')})});
window.__parts=[];
window.__begin=function(){window.__parts=[]};
window.__chunk=function(s){window.__parts.push(s)};
window.__end=function(){
  try{
    var arrs=window.__parts.map(function(s){var b=atob(s);var a=new Uint8Array(b.length);for(var i=0;i<b.length;i++)a[i]=b.charCodeAt(i);return a});
    window.__parts=[];
    if(lastUrl)URL.revokeObjectURL(lastUrl);
    lastUrl=URL.createObjectURL(new Blob(arrs,{type:'model/gltf-binary'}));
    mv.setAttribute('src',lastUrl);
  }catch(e){send({t:'error',msg:String(e)})}
};
window.__src=function(u){mv.setAttribute('src',u)};
window.__anim=function(n){customElements.whenDefined('model-viewer').then(function(){if(n){mv.setAttribute('animation-name',n)}else{mv.removeAttribute('animation-name')}try{mv.play()}catch(e){}})};
window.__playing=function(on){customElements.whenDefined('model-viewer').then(function(){try{on?mv.play():mv.pause()}catch(e){}})};
window.__rotate=function(on){if(on)mv.setAttribute('auto-rotate','');else mv.removeAttribute('auto-rotate')};
window.__reset=function(){mv.cameraOrbit='25deg 75deg auto';mv.fieldOfView='auto';try{mv.jumpCameraToGoal()}catch(e){}};
send({t:'ready'});
</script></body></html>`;

const CHUNK = 384 * 1024; // multiple of 4 so every chunk decodes on its own

export interface ViewerHandle {
  play: (on: boolean) => void;
  reset: () => void;
}

interface Props {
  local?: string;
  remote?: string;
  animation?: string | null;
  autoRotate?: boolean;
  onAnimations?: (names: string[]) => void;
  handleRef?: React.MutableRefObject<ViewerHandle | null>;
}

export default function ModelViewer({ local, remote, animation, autoRotate = true, onAnimations, handleRef }: Props) {
  const web = useRef<WebView>(null);
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const triedDownload = useRef(false);
  const loadedKey = useRef('');

  const js = (code: string) => web.current?.injectJavaScript(code + ';true;');

  const streamFile = useCallback(async (uri: string) => {
    const b64 = await readBase64(uri);
    js('window.__begin()');
    for (let i = 0; i < b64.length; i += CHUNK) js('window.__chunk(' + JSON.stringify(b64.slice(i, i + CHUNK)) + ')');
    js('window.__end()');
  }, []);

  const load = useCallback(async () => {
    const key = (local || '') + '|' + (remote || '');
    if (loadedKey.current === key) return;
    loadedKey.current = key;
    setLoading(true);
    setError(null);
    setProgress(0);
    triedDownload.current = false;
    try {
      if (local && (await exists(local))) await streamFile(local);
      else if (remote) js('window.__src(' + JSON.stringify(remote) + ')');
      else { setLoading(false); setError('No model file yet.'); }
    } catch (e: any) {
      setLoading(false);
      setError(String(e?.message || e));
    }
  }, [local, remote, streamFile]);

  useEffect(() => { if (ready) load(); }, [ready, load]);
  useEffect(() => { if (ready) js('window.__anim(' + JSON.stringify(animation || '') + ')'); }, [ready, animation]);
  useEffect(() => { if (ready) js('window.__rotate(' + (autoRotate ? 'true' : 'false') + ')'); }, [ready, autoRotate]);

  useEffect(() => {
    if (!handleRef) return;
    handleRef.current = {
      play: (on) => js('window.__playing(' + (on ? 'true' : 'false') + ')'),
      reset: () => js('window.__reset()'),
    };
  });

  const onMessage = useCallback(async (e: any) => {
    let m: any;
    try { m = JSON.parse(e.nativeEvent.data); } catch { return; }
    if (m.t === 'ready') setReady(true);
    else if (m.t === 'progress') setProgress(m.v || 0);
    else if (m.t === 'load') {
      setLoading(false);
      onAnimations?.(Array.isArray(m.anims) ? m.anims : []);
    } else if (m.t === 'error') {
      // Remote link blocked or broken: fetch it natively, then stream it in.
      if (remote && !triedDownload.current) {
        triedDownload.current = true;
        try {
          const tmp = FileSystem.cacheDirectory + 'view-' + Date.now() + '.glb';
          const r = await FileSystem.downloadAsync(remote, tmp);
          if (r.status >= 200 && r.status < 300) { await streamFile(r.uri); return; }
        } catch { /* fall through */ }
      }
      setLoading(false);
      setError('This model could not be shown. Its download link may have expired.');
    }
  }, [remote, onAnimations, streamFile]);

  return (
    <View style={StyleSheet.absoluteFill}>
      <WebView
        ref={web}
        originWhitelist={['*']}
        source={{ html: HTML, baseUrl: 'https://forma.app/' }}
        onMessage={onMessage}
        style={{ flex: 1, backgroundColor: 'transparent' }}
        containerStyle={{ backgroundColor: 'transparent' }}
        javaScriptEnabled
        domStorageEnabled
        allowsInlineMediaPlayback
        mixedContentMode="always"
        androidLayerType="hardware"
        overScrollMode="never"
        scrollEnabled={false}
        bounces={false}
        setSupportMultipleWindows={false}
        onError={() => { setLoading(false); setError('The 3D viewer needs an internet connection the first time.'); }}
      />
      {loading && !error && (
        <View pointerEvents="none" style={styles.center}>
          <ActivityIndicator color={C.accent} />
          <Text style={styles.small}>{progress > 0 ? `Loading model ${Math.round(progress * 100)}%` : 'Preparing viewer'}</Text>
        </View>
      )}
      {error && (
        <View pointerEvents="none" style={styles.center}>
          <Text style={[styles.small, { color: C.sub, textAlign: 'center', paddingHorizontal: 32 }]}>{error}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', gap: 10 },
  small: { color: C.mute, fontFamily: F.medium, fontSize: 13 },
});
