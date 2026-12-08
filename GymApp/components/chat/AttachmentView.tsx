// Cómo se ve dentro de una burbuja del chat una foto, un vídeo, una nota de voz o un archivo.
import React, { useState } from 'react';
import { Linking, Modal, Platform, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { Download, FileText, Pause, Play, X } from 'lucide-react-native';
import { ChatAttachment, chatFileUrl } from '../../services/api';
import { Colors, Fonts } from '../../constants/colors';

const MAX_W = 240;

export function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
}

export function formatTime(s: number) {
  const t = Math.max(0, Math.floor(s || 0));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
}

// Abre o descarga el archivo (en la web, en otra pestaña)
export function openFile(a: ChatAttachment, download = false) {
  const url = chatFileUrl(a, download);
  if (Platform.OS === 'web') window.open(url, '_blank', 'noopener');
  else Linking.openURL(url);
}

export default function AttachmentView({ a, mine }: { a: ChatAttachment; mine: boolean }) {
  if (a.kind === 'image') return <ImageAttachment a={a} />;
  if (a.kind === 'video') return <VideoAttachment a={a} />;
  if (a.kind === 'audio') return <AudioAttachment a={a} mine={mine} />;
  return <FileAttachment a={a} mine={mine} />;
}

// ── Foto: miniatura; al tocarla se ve a pantalla completa ──
function ImageAttachment({ a }: { a: ChatAttachment }) {
  const [ratio, setRatio] = useState(1);
  const [open, setOpen] = useState(false);
  const uri = chatFileUrl(a);
  return (
    <>
      <Pressable onPress={() => setOpen(true)} accessibilityRole="imagebutton" accessibilityLabel="Ver foto">
        <Image
          source={{ uri }}
          style={[st.media, { width: MAX_W, height: Math.min(MAX_W / ratio, 320) }]}
          contentFit="cover"
          onLoad={e => { const { width, height } = e.source; if (width && height) setRatio(width / height); }}
        />
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={st.viewer}>
          <Image source={{ uri }} style={{ flex: 1, width: '100%' }} contentFit="contain" />
          <View style={st.viewerBar}>
            <TouchableOpacity onPress={() => openFile(a, true)} style={st.viewerBtn} accessibilityRole="button" accessibilityLabel="Descargar foto">
              <Download size={20} color="#fff" />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setOpen(false)} style={st.viewerBtn} accessibilityRole="button" accessibilityLabel="Cerrar">
              <X size={22} color="#fff" />
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </>
  );
}

// ── Vídeo con sus controles (play, pantalla completa…) ──
function VideoAttachment({ a }: { a: ChatAttachment }) {
  const player = useVideoPlayer({ uri: chatFileUrl(a) }, p => { p.loop = false; });
  return (
    <VideoView
      player={player}
      style={[st.media, { width: MAX_W, height: MAX_W * 0.75, backgroundColor: '#000' }]}
      nativeControls
      contentFit="contain"
      fullscreenOptions={{ enable: true }}
    />
  );
}

// ── Nota de voz: botón de play, barra de avance y tiempo ──
function AudioAttachment({ a, mine }: { a: ChatAttachment; mine: boolean }) {
  const player = useAudioPlayer({ uri: chatFileUrl(a) }, { updateInterval: 250 });
  const status = useAudioPlayerStatus(player);
  const total = status.duration || a.duration_s || 0;
  const pct = total ? Math.min(status.currentTime / total, 1) : 0;
  const toggle = () => {
    if (status.playing) player.pause();
    else {
      if (status.didJustFinish || (total && status.currentTime >= total - 0.2)) player.seekTo(0);
      player.play();
    }
  };
  return (
    <View style={st.audio}>
      <TouchableOpacity
        onPress={toggle}
        style={[st.play, { backgroundColor: mine ? Colors.ink : Colors.primary }]}
        accessibilityRole="button"
        accessibilityLabel={status.playing ? 'Pausar nota de voz' : 'Escuchar nota de voz'}
      >
        {status.playing
          ? <Pause size={18} color={mine ? Colors.primary : Colors.ink} fill={mine ? Colors.primary : Colors.ink} />
          : <Play size={18} color={mine ? Colors.primary : Colors.ink} fill={mine ? Colors.primary : Colors.ink} />}
      </TouchableOpacity>
      <View style={{ flex: 1, gap: 6 }}>
        <View style={[st.track, { backgroundColor: mine ? 'rgba(22,24,29,0.18)' : '#E6E8E0' }]}>
          <View style={[st.fill, { width: `${pct * 100}%`, backgroundColor: mine ? Colors.ink : Colors.primaryDark }]} />
        </View>
        <Text style={st.audioTime}>
          {status.playing || status.currentTime > 0 ? formatTime(status.currentTime) : formatTime(total)}
        </Text>
      </View>
    </View>
  );
}

// ── Documento: icono, nombre y tamaño; al tocarlo se descarga ──
function FileAttachment({ a, mine }: { a: ChatAttachment; mine: boolean }) {
  const ext = a.name.includes('.') ? a.name.split('.').pop()!.toUpperCase() : 'ARCHIVO';
  return (
    <TouchableOpacity onPress={() => openFile(a, true)} style={[st.file, mine && { backgroundColor: 'rgba(255,255,255,0.45)' }]}
      accessibilityRole="button" accessibilityLabel={`Descargar ${a.name}`}>
      <View style={st.fileIcon}><FileText size={20} color={Colors.ink} /></View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={st.fileName} numberOfLines={2}>{a.name}</Text>
        <Text style={st.fileMeta}>{ext} · {formatSize(a.size)}</Text>
      </View>
      <Download size={18} color={Colors.ink} />
    </TouchableOpacity>
  );
}

const st = StyleSheet.create({
  media: { borderRadius: 14, maxWidth: '100%', backgroundColor: '#EFF0EA', marginBottom: 4 },
  viewer: { flex: 1, backgroundColor: 'rgba(10,11,13,0.96)' },
  viewerBar: { position: 'absolute', top: 16, right: 16, flexDirection: 'row', gap: 10 },
  viewerBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center' },
  audio: { flexDirection: 'row', alignItems: 'center', gap: 10, width: 230, maxWidth: '100%', paddingVertical: 2 },
  play: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  track: { height: 5, borderRadius: 3, overflow: 'hidden' },
  fill: { height: 5, borderRadius: 3 },
  audioTime: { fontSize: 11.5, fontFamily: Fonts.semibold, color: Colors.textSecondary },
  file: {
    flexDirection: 'row', alignItems: 'center', gap: 10, width: 250, maxWidth: '100%', padding: 10,
    borderRadius: 14, backgroundColor: Colors.background, marginBottom: 4,
  },
  fileIcon: { width: 38, height: 38, borderRadius: 10, backgroundColor: Colors.primaryLight, alignItems: 'center', justifyContent: 'center' },
  fileName: { fontSize: 13.5, fontFamily: Fonts.bold, color: Colors.ink },
  fileMeta: { fontSize: 11.5, fontFamily: Fonts.regular, color: Colors.textSecondary, marginTop: 2 },
});
