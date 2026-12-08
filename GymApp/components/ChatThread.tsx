// Una conversación del chat: los mensajes en burbujas y la caja para escribir.
// La usan el cliente (su chat con la entrenadora) y la entrenadora (el chat con cada cliente).
// Los mensajes nuevos se piden al servidor cada pocos segundos mientras la pantalla está abierta.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, AppState, KeyboardAvoidingView, Platform, ScrollView, ScrollViewInstance, StyleSheet, Text,
  TextInput, TouchableOpacity, View,
} from 'react-native';
import { Camera, ChevronLeft, FileText, ImageIcon, MessageCircle, Mic, Paperclip, SendHorizontal, Video, X } from 'lucide-react-native';
import { Image } from 'expo-image';
import { ChatMessage, ChatPartner, getChatMessages, sendChatAttachment, sendChatMessage } from '../services/api';
import { notify } from '../services/ui';
import { CardShadow, Colors, Fonts } from '../constants/colors';
import { Avatar, IconBox } from './ui/kit';
import AttachmentView, { formatSize } from './chat/AttachmentView';
import VoiceRecorder from './chat/VoiceRecorder';
import { Picked, pickDocument, pickFromGallery, takeWithCamera } from './chat/pickers';

const POLL_MS = 4000;

// Aviso a quien le interese (el globo de la pestaña) de que se ha leído o enviado algo
const listeners = new Set<() => void>();
export function onChatChanged(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
const chatChanged = () => listeners.forEach(fn => fn());

// ── Repite `fn` cada `ms` mientras `active` y la app/pestaña esté a la vista ──
export function usePolling(fn: () => void, ms: number, active = true) {
  const saved = useRef(fn);
  useEffect(() => { saved.current = fn; }, [fn]);
  useEffect(() => {
    if (!active) return;
    const visible = () =>
      Platform.OS === 'web'
        ? typeof document === 'undefined' || document.visibilityState !== 'hidden'
        : AppState.currentState === 'active';
    const id = setInterval(() => { if (visible()) saved.current(); }, ms);
    // Al volver a la app (o a la pestaña del navegador) se comprueba enseguida
    const sub = AppState.addEventListener('change', s => { if (s === 'active') saved.current(); });
    const onVis = () => { if (visible()) saved.current(); };
    if (Platform.OS === 'web' && typeof document !== 'undefined') document.addEventListener('visibilitychange', onVis);
    return () => {
      clearInterval(id);
      sub.remove();
      if (Platform.OS === 'web' && typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVis);
    };
  }, [ms, active]);
}

const pad = (n: number) => String(n).padStart(2, '0');
const hhmm = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

function dayLabel(d: Date) {
  const today = new Date();
  const yest = new Date(); yest.setDate(today.getDate() - 1);
  if (sameDay(d, today)) return 'Hoy';
  if (sameDay(d, yest)) return 'Ayer';
  return d.toLocaleDateString('es-ES', {
    weekday: 'long', day: 'numeric', month: 'long',
    ...(d.getFullYear() !== today.getFullYear() ? { year: 'numeric' } : {}),
  });
}

export default function ChatThread({ clientId, onBack, onChange, embedded }: {
  clientId?: number | null;       // la entrenadora indica con quién habla; el cliente no
  onBack?: () => void;            // botón "atrás" (móvil de la entrenadora)
  onChange?: () => void;          // avisa cuando se envía o se lee algo (para refrescar la lista)
  embedded?: boolean;             // dentro del panel a dos columnas del ordenador
}) {
  const [partner, setPartner] = useState<ChatPartner | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [readUntil, setReadUntil] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [attach, setAttach] = useState<Picked | null>(null);     // foto/vídeo/archivo a punto de enviar
  const [menuOpen, setMenuOpen] = useState(false);
  const [recording, setRecording] = useState(false);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const lastId = useRef(0);
  const busy = useRef(false);

  // Carga inicial (y al cambiar de cliente)
  useEffect(() => {
    let alive = true;
    setLoading(true); setError(null); setMessages([]); setPartner(null); lastId.current = 0;
    getChatMessages(clientId)
      .then(r => {
        if (!alive) return;
        setPartner(r.partner);
        setMessages(r.messages);
        setReadUntil(r.read_until);
        lastId.current = r.messages.length ? r.messages[r.messages.length - 1].id : 0;
        onChange?.(); chatChanged();
      })
      .catch(e => alive && setError(e.message))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [clientId]);

  // Pregunta por mensajes nuevos
  const poll = useCallback(async () => {
    if (busy.current || loading || error) return;
    busy.current = true;
    try {
      const r = await getChatMessages(clientId, lastId.current);
      setReadUntil(r.read_until);
      if (r.messages.length) {
        setMessages(prev => {
          const seen = new Set(prev.map(m => m.id));
          return [...prev, ...r.messages.filter(m => !seen.has(m.id))];
        });
        lastId.current = Math.max(lastId.current, ...r.messages.map(m => m.id));
        if (r.messages.some(m => !m.mine)) { onChange?.(); chatChanged(); }
      }
    } catch { /* sin conexión: se vuelve a intentar en el siguiente turno */ }
    finally { busy.current = false; }
  }, [clientId, loading, error]);
  usePolling(poll, POLL_MS, !loading && !error);

  const added = (m: ChatMessage) => {
    setMessages(prev => (prev.some(x => x.id === m.id) ? prev : [...prev, m]));
    lastId.current = Math.max(lastId.current, m.id);
    onChange?.(); chatChanged();
  };

  // Envía el texto, o la foto/vídeo/archivo elegido con el texto como pie
  const send = async () => {
    const body = text.trim();
    if ((!body && !attach) || sending) return;
    setSending(true);
    try {
      const m = attach
        ? await sendChatAttachment(attach, { clientId, body })
        : await sendChatMessage(body, clientId);
      setText('');
      setAttach(null);
      added(m);
    } catch (e: any) {
      notify('No se pudo enviar', e.message);
    } finally {
      setSending(false);
    }
  };

  const sendVoice = async (file: Picked, durationS: number) => {
    setRecording(false);
    setSending(true);
    try {
      added(await sendChatAttachment(file, { clientId, durationS }));
    } catch (e: any) {
      notify('No se pudo enviar la nota de voz', e.message);
    } finally {
      setSending(false);
    }
  };

  const choose = async (how: 'gallery' | 'camera' | 'document') => {
    setMenuOpen(false);
    try {
      const f = how === 'gallery' ? await pickFromGallery() : how === 'camera' ? await takeWithCamera() : await pickDocument();
      if (f) setAttach(f);
    } catch (e: any) {
      notify('No se pudo abrir', e?.message ?? 'Inténtalo de nuevo');
    }
  };

  // En el ordenador, Intro envía y Mayús+Intro hace un salto de línea
  const onKeyPress = (e: any) => {
    if (Platform.OS !== 'web') return;
    if (e.nativeEvent?.key === 'Enter' && !e.nativeEvent?.shiftKey) {
      e.preventDefault?.();
      send();
    }
  };

  const lastMine = [...messages].reverse().find(m => m.mine);
  const isClient = !clientId;
  const inactive = partner?.status === 'suspended';

  return (
    <KeyboardAvoidingView
      style={[st.wrap, embedded && st.embedded]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
    >
      {/* Cabecera con la otra persona */}
      <View style={st.head}>
        {onBack && (
          <TouchableOpacity onPress={onBack} accessibilityRole="button" accessibilityLabel="Volver a las conversaciones" hitSlop={10} style={st.back}>
            <ChevronLeft size={22} color={Colors.ink} />
          </TouchableOpacity>
        )}
        <Avatar name={partner?.name ?? '…'} size={42} uri={partner?.avatar} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={st.headName} numberOfLines={1}>{partner?.name ?? 'Cargando…'}</Text>
          <Text style={st.headSub} numberOfLines={1}>
            {isClient ? 'Tu entrenadora' : inactive ? 'Suscripción cancelada' : 'Cliente'}
          </Text>
        </View>
      </View>

      {/* Mensajes */}
      {loading ? (
        <View style={st.center}><ActivityIndicator color={Colors.ink} /></View>
      ) : error ? (
        <View style={st.center}><Text style={st.empty}>{error}</Text></View>
      ) : (
        <ScrollView
          ref={scrollRef}
          style={{ flex: 1 }}
          contentContainerStyle={st.list}
          keyboardShouldPersistTaps="handled"
          onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: false })}
        >
          {messages.length === 0 && (
            <View style={st.emptyBox}>
              <IconBox size={56}><MessageCircle size={26} color={Colors.ink} /></IconBox>
              <Text style={st.emptyTitle}>Aún no hay mensajes</Text>
              <Text style={st.empty}>
                {isClient
                  ? 'Escribe aquí cualquier duda sobre tus entrenos. Tu entrenadora te contestará en cuanto pueda.'
                  : `Escribe el primer mensaje a ${partner?.name?.split(' ')[0] ?? 'tu cliente'}.`}
              </Text>
            </View>
          )}
          {messages.map((m, i) => {
            const d = new Date(m.created_at);
            const prev = i > 0 ? new Date(messages[i - 1].created_at) : null;
            const newDay = !prev || !sameDay(prev, d);
            const grouped = !newDay && messages[i - 1].mine === m.mine;
            return (
              <View key={m.id}>
                {newDay && <Text style={st.day}>{dayLabel(d)}</Text>}
                <View style={[st.bubble, m.mine ? st.mine : st.theirs, grouped && { marginTop: 3 },
                  !!m.attachment && (m.attachment.kind === 'image' || m.attachment.kind === 'video') && st.mediaBubble]}>
                  {!!m.attachment && <AttachmentView a={m.attachment} mine={m.mine} />}
                  {!!m.body && <Text style={[st.body, !!m.attachment && { paddingHorizontal: 4 }]} selectable>{m.body}</Text>}
                  <Text style={[st.time, m.mine && { color: '#4F5410' }]}>{hhmm(d)}</Text>
                </View>
                {m === lastMine && (
                  <Text style={st.status}>{m.id <= readUntil ? 'Leído' : 'Enviado'}</Text>
                )}
              </View>
            );
          })}
        </ScrollView>
      )}

      {/* Lo elegido para enviar (foto, vídeo o archivo), con el texto como pie */}
      {!!attach && !recording && (
        <View style={st.preview}>
          {attach.kind === 'image' && attach.previewUri
            ? <Image source={{ uri: attach.previewUri }} style={st.previewThumb} contentFit="cover" />
            : (
              <View style={[st.previewThumb, { alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.primaryLight }]}>
                {attach.kind === 'video' ? <Video size={22} color={Colors.ink} /> : <FileText size={22} color={Colors.ink} />}
              </View>
            )}
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={st.previewName} numberOfLines={1}>
              {attach.kind === 'image' ? 'Foto' : attach.kind === 'video' ? 'Vídeo' : attach.name}
            </Text>
            <Text style={st.previewMeta} numberOfLines={1}>
              {attach.size ? formatSize(attach.size) : ''}{attach.size ? ' · ' : ''}Puedes añadir un texto
            </Text>
          </View>
          <TouchableOpacity onPress={() => setAttach(null)} disabled={sending} hitSlop={8} style={st.previewX}
            accessibilityRole="button" accessibilityLabel="Quitar archivo">
            <X size={18} color={Colors.ink} />
          </TouchableOpacity>
        </View>
      )}

      {/* Menú del clip: qué se quiere enviar */}
      {menuOpen && (
        <View style={st.menu}>
          <MenuItem icon={<ImageIcon size={20} color={Colors.ink} />} label="Foto o vídeo" onPress={() => choose('gallery')} />
          {Platform.OS !== 'web' && <MenuItem icon={<Camera size={20} color={Colors.ink} />} label="Cámara" onPress={() => choose('camera')} />}
          <MenuItem icon={<FileText size={20} color={Colors.ink} />} label="Documento" onPress={() => choose('document')} />
        </View>
      )}

      {/* Caja para escribir */}
      <View style={st.composer}>
        {recording ? (
          <VoiceRecorder onCancel={() => setRecording(false)} onDone={sendVoice} />
        ) : (
          <>
            <TouchableOpacity
              onPress={() => setMenuOpen(o => !o)}
              disabled={loading || !!error || sending}
              accessibilityRole="button"
              accessibilityLabel="Adjuntar foto, vídeo o documento"
              style={[st.iconBtn, menuOpen && { backgroundColor: Colors.primaryLight }]}
            >
              {menuOpen ? <X size={21} color={Colors.ink} /> : <Paperclip size={21} color={Colors.ink} />}
            </TouchableOpacity>
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder={attach ? 'Añade un texto (opcional)…' : isClient ? 'Escribe a tu entrenadora…' : 'Escribe un mensaje…'}
              placeholderTextColor={Colors.textMuted}
              style={[st.input, Platform.OS === 'web' && ({ outlineStyle: 'none' } as any)]}
              multiline
              maxLength={2000}
              onKeyPress={onKeyPress}
              editable={!loading && !error}
              accessibilityLabel="Mensaje"
            />
            {text.trim() || attach || sending ? (
              <TouchableOpacity
                onPress={send}
                disabled={sending}
                accessibilityRole="button"
                accessibilityLabel="Enviar mensaje"
                style={[st.sendBtn, sending && { opacity: 0.6 }]}
              >
                {sending ? <ActivityIndicator color={Colors.ink} /> : <SendHorizontal size={20} color={Colors.ink} />}
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                onPress={() => { setMenuOpen(false); setRecording(true); }}
                disabled={loading || !!error}
                accessibilityRole="button"
                accessibilityLabel="Grabar nota de voz"
                style={st.sendBtn}
              >
                <Mic size={20} color={Colors.ink} />
              </TouchableOpacity>
            )}
          </>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

function MenuItem({ icon, label, onPress }: { icon: React.ReactNode; label: string; onPress: () => void }) {
  return (
    <TouchableOpacity onPress={onPress} style={st.menuItem} accessibilityRole="button">
      <View style={st.menuIcon}>{icon}</View>
      <Text style={st.menuText}>{label}</Text>
    </TouchableOpacity>
  );
}

const st = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: Colors.background },
  embedded: { backgroundColor: Colors.surface, borderRadius: 22, overflow: 'hidden', ...CardShadow },
  head: {
    flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12,
    backgroundColor: Colors.surface, borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  back: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F1F2EC' },
  headName: { fontSize: 16, fontFamily: Fonts.bold, color: Colors.ink },
  headSub: { fontSize: 12.5, fontFamily: Fonts.regular, color: Colors.textSecondary },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  list: { padding: 16, paddingBottom: 8, flexGrow: 1 },
  emptyBox: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, paddingVertical: 40, paddingHorizontal: 24 },
  emptyTitle: { fontSize: 16, fontFamily: Fonts.bold, color: Colors.ink },
  empty: { fontSize: 14, fontFamily: Fonts.regular, color: Colors.textSecondary, textAlign: 'center', maxWidth: 340 },
  day: {
    alignSelf: 'center', marginVertical: 12, paddingHorizontal: 12, paddingVertical: 4, borderRadius: 999,
    backgroundColor: '#EFF0EA', fontSize: 12, fontFamily: Fonts.semibold, color: '#5F625A', overflow: 'hidden',
  },
  bubble: { maxWidth: '82%', borderRadius: 18, paddingHorizontal: 14, paddingTop: 9, paddingBottom: 6, marginTop: 8 },
  mine: { alignSelf: 'flex-end', backgroundColor: Colors.primary, borderBottomRightRadius: 6 },
  theirs: { alignSelf: 'flex-start', backgroundColor: Colors.surface, borderBottomLeftRadius: 6, borderWidth: 1, borderColor: Colors.border },
  body: { fontSize: 15, lineHeight: 21, fontFamily: Fonts.regular, color: Colors.ink },
  time: { fontSize: 11, fontFamily: Fonts.regular, color: Colors.textMuted, alignSelf: 'flex-end', marginTop: 2 },
  status: { alignSelf: 'flex-end', fontSize: 11.5, fontFamily: Fonts.semibold, color: Colors.textSecondary, marginTop: 3, marginRight: 4 },
  composer: {
    flexDirection: 'row', alignItems: 'flex-end', gap: 10, padding: 10, paddingHorizontal: 12,
    backgroundColor: Colors.surface, borderTopWidth: 1, borderTopColor: Colors.border,
  },
  input: {
    flex: 1, minHeight: 46, maxHeight: 130, borderRadius: 23, borderWidth: 1, borderColor: Colors.border,
    backgroundColor: Colors.background, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12,
    fontSize: 15, fontFamily: Fonts.regular, color: Colors.ink,
  },
  mediaBubble: { paddingHorizontal: 5, paddingTop: 5 },
  iconBtn: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F1F2EC' },
  preview: {
    flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 12, marginBottom: 8, padding: 10,
    borderRadius: 18, backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border,
  },
  previewThumb: { width: 52, height: 52, borderRadius: 12 },
  previewName: { fontSize: 14, fontFamily: Fonts.bold, color: Colors.ink },
  previewMeta: { fontSize: 12, fontFamily: Fonts.regular, color: Colors.textSecondary, marginTop: 2 },
  previewX: { width: 32, height: 32, borderRadius: 16, backgroundColor: '#F1F2EC', alignItems: 'center', justifyContent: 'center' },
  menu: {
    marginHorizontal: 12, marginBottom: 8, padding: 6, borderRadius: 18, backgroundColor: Colors.surface,
    borderWidth: 1, borderColor: Colors.border, alignSelf: 'flex-start', minWidth: 220, ...CardShadow,
  },
  menuItem: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, paddingHorizontal: 8, borderRadius: 12 },
  menuIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: Colors.primaryLight, alignItems: 'center', justifyContent: 'center' },
  menuText: { fontSize: 14.5, fontFamily: Fonts.semibold, color: Colors.ink },
  sendBtn: { width: 46, height: 46, borderRadius: 23, backgroundColor: Colors.primary, alignItems: 'center', justifyContent: 'center' },
});
