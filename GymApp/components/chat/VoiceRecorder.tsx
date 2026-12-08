// Barra de grabación de una nota de voz. Empieza a grabar al aparecer; la papelera la descarta
// y la flecha la envía. Máximo 5 minutos.
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import {
  RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder, useAudioRecorderState,
} from 'expo-audio';
import { SendHorizontal, Trash2 } from 'lucide-react-native';
import { notify } from '../../services/ui';
import { Colors, Fonts } from '../../constants/colors';
import { formatTime } from './AttachmentView';
import type { Picked } from './pickers';

const MAX_MS = 5 * 60 * 1000;

export default function VoiceRecorder({ onCancel, onDone }: {
  onCancel: () => void;
  onDone: (file: Picked, durationS: number) => void;
}) {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const state = useAudioRecorderState(recorder, 250);
  const [ready, setReady] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const perm = await requestRecordingPermissionsAsync();
        if (!perm.granted) {
          notify('Sin micrófono', 'Para grabar notas de voz, permite el uso del micrófono en los ajustes.');
          onCancel();
          return;
        }
        await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
        await recorder.prepareToRecordAsync();
        if (!alive) return;
        recorder.record();
        started.current = true;
        setReady(true);
      } catch {
        notify('No se pudo grabar', 'Comprueba que ninguna otra app está usando el micrófono.');
        onCancel();
      }
    })();
    return () => {
      alive = false;
      if (started.current) recorder.stop().catch(() => {});
      setAudioModeAsync({ allowsRecording: false }).catch(() => {});
    };
  }, []);

  const finish = async () => {
    if (finishing || !started.current) return;
    setFinishing(true);
    const durationS = Math.max(1, Math.round((recorder.currentTime || state.durationMillis / 1000 || 1)));
    try {
      await recorder.stop();
      started.current = false;
      const uri = recorder.uri;
      if (!uri) throw new Error('sin audio');
      if (Platform.OS === 'web') {
        const blob = await (await fetch(uri)).blob();
        const type = (blob.type || 'audio/webm').split(';')[0];
        const ext = type.includes('mp4') ? 'm4a' : type.split('/')[1] || 'webm';
        onDone({ kind: 'audio', uri, name: `nota-de-voz.${ext}`, type, blob, size: blob.size }, durationS);
      } else {
        onDone({ kind: 'audio', uri, name: 'nota-de-voz.m4a', type: 'audio/m4a' }, durationS);
      }
    } catch {
      notify('No se pudo grabar', 'Inténtalo de nuevo.');
      onCancel();
    }
  };

  // Al llegar al máximo se envía sola
  useEffect(() => { if (state.durationMillis >= MAX_MS) finish(); }, [state.durationMillis]);

  return (
    <View style={st.bar}>
      <TouchableOpacity onPress={onCancel} style={st.icon} accessibilityRole="button" accessibilityLabel="Descartar nota de voz">
        <Trash2 size={20} color={Colors.error} />
      </TouchableOpacity>
      <View style={st.pill}>
        <View style={[st.dot, !ready && { opacity: 0.3 }]} />
        <Text style={st.time}>{ready ? formatTime(state.durationMillis / 1000) : 'Preparando…'}</Text>
        <Text style={st.hint} numberOfLines={1}>Grabando nota de voz</Text>
      </View>
      <TouchableOpacity onPress={finish} disabled={!ready || finishing} style={[st.send, (!ready || finishing) && { opacity: 0.5 }]}
        accessibilityRole="button" accessibilityLabel="Enviar nota de voz">
        {finishing ? <ActivityIndicator color={Colors.ink} /> : <SendHorizontal size={20} color={Colors.ink} />}
      </TouchableOpacity>
    </View>
  );
}

const st = StyleSheet.create({
  bar: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  icon: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.errorLight },
  pill: {
    flex: 1, minHeight: 46, borderRadius: 23, backgroundColor: Colors.background, borderWidth: 1, borderColor: Colors.border,
    flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16,
  },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: Colors.error },
  time: { fontSize: 15, fontFamily: Fonts.bold, color: Colors.ink, minWidth: 40 },
  hint: { flex: 1, fontSize: 13, fontFamily: Fonts.regular, color: Colors.textSecondary },
  send: { width: 46, height: 46, borderRadius: 23, backgroundColor: Colors.primary, alignItems: 'center', justifyContent: 'center' },
});
