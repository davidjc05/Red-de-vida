// Chat. El cliente ve directamente su conversación con la entrenadora.
// La entrenadora ve la lista de clientes (los que tienen mensajes nuevos arriba, con un globo
// con cuántos hay sin leer) y abre la conversación de cada uno. En el ordenador se ven las dos
// cosas a la vez, en dos columnas. Se puede abrir un cliente concreto con /chat?client=ID.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { MessageCircle, Search } from 'lucide-react-native';
import { ChatConversation, getConversations, getMe } from '../../services/api';
import { Colors, Fonts } from '../../constants/colors';
import { Avatar, IconBox, useWide } from '../../components/ui/kit';
import ChatThread, { usePolling } from '../../components/ChatThread';

function whenLabel(iso: string) {
  const d = new Date(iso);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) {
    return d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  }
  const y = new Date(); y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return 'Ayer';
  return d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
}

export default function ChatScreen() {
  const [role, setRole] = useState<'admin' | 'client' | null>(null);

  useEffect(() => {
    getMe().then(me => setRole(me?.role === 'admin' ? 'admin' : 'client')).catch(() => setRole('client'));
  }, []);

  if (role === null) return <View style={st.screen} />;
  if (role === 'client') {
    return (
      <SafeAreaView style={st.screen} edges={['top']}>
        <ClientChat />
      </SafeAreaView>
    );
  }
  return <TrainerInbox />;
}

// El cliente: su conversación, centrada en el ordenador
function ClientChat() {
  const wide = useWide();
  // Solo se pregunta por mensajes nuevos con la pestaña abierta
  const [focused, setFocused] = useState(true);
  useFocusEffect(useCallback(() => { setFocused(true); return () => setFocused(false); }, []));
  if (!focused) return <View style={st.screen} />;
  return (
    <View style={[{ flex: 1 }, wide && { padding: 28, alignItems: 'center' }]}>
      <View style={{ flex: 1, width: '100%', maxWidth: wide ? 820 : undefined }}>
        <ChatThread embedded={wide} />
      </View>
    </View>
  );
}

// La entrenadora: bandeja de conversaciones
function TrainerInbox() {
  const wide = useWide();
  const router = useRouter();
  const params = useLocalSearchParams<{ client?: string }>();
  const [rows, setRows] = useState<ChatConversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [openId, setOpenId] = useState<number | null>(null);
  const [focused, setFocused] = useState(true);

  const load = useCallback(async () => {
    // Si falla (servidor dormido o aún sin actualizar), se dice; antes parecía que no había clientes
    try { setRows(await getConversations()); setLoadError(null); }
    catch (e: any) { setLoadError(e?.message || 'No se pudo conectar con el servidor'); }
    finally { setLoading(false); }
  }, []);

  useFocusEffect(useCallback(() => {
    setFocused(true);
    load();
    return () => setFocused(false);
  }, [load]));
  usePolling(load, 15000, focused);

  // Abrir directamente un cliente (desde su ficha en "Clientes")
  useEffect(() => {
    const id = Number(params.client);
    if (id) {
      setOpenId(id);
      router.setParams({ client: undefined });
    }
  }, [params.client]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? rows.filter(r => r.name.toLowerCase().includes(q)) : rows;
  }, [rows, query]);
  const totalUnread = rows.reduce((n, r) => n + r.unread, 0);

  const list = (
    <View style={{ flex: 1 }}>
      <View style={[st.listHead, wide && { paddingHorizontal: 0, paddingTop: 0 }]}>
        <Text style={st.title}>Chat</Text>
        <Text style={st.sub}>
          {totalUnread ? `${totalUnread} mensaje${totalUnread === 1 ? '' : 's'} sin leer` : 'Habla con cada cliente por separado.'}
        </Text>
        <View style={st.search}>
          <Search size={17} color={Colors.textMuted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Buscar cliente"
            placeholderTextColor={Colors.textMuted}
            style={st.searchInput}
            accessibilityLabel="Buscar cliente"
          />
        </View>
      </View>
      {loading ? (
        <ActivityIndicator color={Colors.ink} style={{ marginTop: 30 }} />
      ) : loadError && rows.length === 0 ? (
        <View style={{ alignItems: 'center', gap: 12, marginTop: 30, paddingHorizontal: 16 }}>
          <Text style={[st.sub, { textAlign: 'center' }]}>
            {loadError === 'Not Found'
              ? 'El servidor todavía no tiene el chat. Render tarda unos minutos en actualizarse: vuelve a intentarlo en un rato.'
              : `No se pudo cargar el chat: ${loadError}`}
          </Text>
          <TouchableOpacity onPress={() => { setLoading(true); load(); }} accessibilityRole="button" style={st.retry}>
            <Text style={st.retryText}>Reintentar</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <ScrollView contentContainerStyle={[{ paddingBottom: 24 }, !wide && { paddingHorizontal: 16 }]} keyboardShouldPersistTaps="handled">
          {shown.length === 0 && (
            <Text style={[st.sub, { textAlign: 'center', marginTop: 30 }]}>
              {rows.length ? 'Ningún cliente con ese nombre.' : 'Aún no tienes clientes aprobados.'}
            </Text>
          )}
          {shown.map(r => {
            const on = r.client_id === openId;
            return (
              <TouchableOpacity
                key={r.client_id}
                onPress={() => setOpenId(r.client_id)}
                accessibilityRole="button"
                accessibilityLabel={`Chat con ${r.name}${r.unread ? `, ${r.unread} sin leer` : ''}`}
                style={[st.row, on && wide && { backgroundColor: Colors.primaryLight }]}
              >
                <Avatar name={r.name} size={46} uri={r.avatar} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Text style={[st.rowName, { flex: 1 }]} numberOfLines={1}>{r.name}</Text>
                    {r.last_message && <Text style={[st.when, r.unread > 0 && { color: Colors.accent, fontFamily: Fonts.bold }]}>{whenLabel(r.last_message.created_at)}</Text>}
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 }}>
                    <Text style={[st.preview, r.unread > 0 && { color: Colors.ink, fontFamily: Fonts.semibold }]} numberOfLines={1}>
                      {r.last_message ? `${r.last_message.mine ? 'Tú: ' : ''}${r.last_message.body}` : r.status === 'suspended' ? 'Suscripción cancelada' : 'Sin mensajes todavía'}
                    </Text>
                    {r.unread > 0 && (
                      <View style={st.badge}><Text style={st.badgeText}>{r.unread > 99 ? '99+' : r.unread}</Text></View>
                    )}
                  </View>
                </View>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      )}
    </View>
  );

  // Ordenador: lista a la izquierda y conversación a la derecha
  if (wide) {
    return (
      <SafeAreaView style={st.screen} edges={['top']}>
        <View style={{ flex: 1, flexDirection: 'row', gap: 24, padding: 28, maxWidth: 1280, width: '100%', alignSelf: 'center' }}>
          <View style={{ width: 340 }}>{list}</View>
          <View style={{ flex: 1 }}>
            {openId && focused ? (
              <ChatThread key={openId} clientId={openId} onChange={load} embedded />
            ) : (
              <View style={[st.placeholder]}>
                <IconBox size={64}><MessageCircle size={30} color={Colors.ink} /></IconBox>
                <Text style={st.placeholderTitle}>Elige una conversación</Text>
                <Text style={st.sub}>Los clientes con mensajes nuevos salen arriba.</Text>
              </View>
            )}
          </View>
        </View>
      </SafeAreaView>
    );
  }

  // Móvil: o la lista, o la conversación abierta
  return (
    <SafeAreaView style={st.screen} edges={['top']}>
      {openId && focused ? (
        <ChatThread key={openId} clientId={openId} onBack={() => { setOpenId(null); load(); }} onChange={load} />
      ) : list}
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  listHead: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12 },
  title: { fontSize: 28, fontFamily: Fonts.extrabold, color: Colors.ink, letterSpacing: -0.6 },
  sub: { fontSize: 14, fontFamily: Fonts.regular, color: Colors.textSecondary, marginTop: 4 },
  search: {
    flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 14, paddingHorizontal: 14,
    height: 46, borderRadius: 23, backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border,
  },
  searchInput: { flex: 1, fontSize: 14.5, fontFamily: Fonts.regular, color: Colors.ink, height: '100%' },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 18,
    backgroundColor: Colors.surface, marginBottom: 8, borderWidth: 1, borderColor: Colors.border,
  },
  rowName: { fontSize: 15, fontFamily: Fonts.bold, color: Colors.ink },
  when: { fontSize: 12, fontFamily: Fonts.regular, color: Colors.textMuted },
  preview: { flex: 1, fontSize: 13.5, fontFamily: Fonts.regular, color: Colors.textSecondary },
  badge: {
    minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, backgroundColor: Colors.primary,
    alignItems: 'center', justifyContent: 'center',
  },
  badgeText: { fontSize: 12, fontFamily: Fonts.extrabold, color: Colors.ink },
  placeholder: {
    flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 22,
    borderWidth: 1.5, borderStyle: 'dashed', borderColor: Colors.border,
  },
  retry: { paddingHorizontal: 20, paddingVertical: 10, borderRadius: 999, backgroundColor: Colors.primary },
  retryText: { fontSize: 14, fontFamily: Fonts.bold, color: Colors.ink },
  placeholderTitle: { fontSize: 17, fontFamily: Fonts.bold, color: Colors.ink, marginTop: 6 },
});
