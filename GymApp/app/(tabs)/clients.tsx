// Pantalla "Clientes" de la entrenadora: resumen del día y de la semana, altas por aprobar,
// la lista de clientes con quién va al día, la ficha de cada cliente (datos, suscripción de 1 o 2
// meses, formularios y entrenos) y los formularios de Google.
// En el ordenador se ve como un panel de control a dos columnas.
import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator, Modal, RefreshControl, ScrollView, StyleSheet, Text, TextInput,
  TouchableOpacity, View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Activity, CalendarDays, ChevronRight, Clock, Dumbbell, FileText, MessageCircle, Search, UserPlus, Users, X } from 'lucide-react-native';
import { getClientAssignments, getMe, getUsers, setUserStatus } from '../../services/api';
import { confirmAction, notify } from '../../services/ui';
import { STATE_INFO, stateOf } from '../../services/workoutState';
import { Colors, Fonts } from '../../constants/colors';
import ClientTracking from '../../components/ClientTracking';
import { SendFormModal, TrainerForms } from '../../components/FormsPanel';
import { ageFrom, formatBirth } from '../../services/dates';
import {
  Avatar, BarChart, Card, Header, IconBox, Pill, PillButton, Screen, SectionTitle, Tone,
  firstName, greeting, useWide,
} from '../../components/ui/kit';
import { ProfileButton } from '../../components/ProfileMenu';

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (s: string) => { const [y, m, d] = s.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
const DAY = 86400000;

const TRACK_C = { bg: Colors.background, surface: Colors.surface, text: Colors.ink, textSub: Colors.textSecondary, border: Colors.border };

type Client = {
  id: number; name: string; email: string; status: string;
  phone?: string | null; country?: string | null; city?: string | null; birth_date?: string | null;
  subscription_until?: string | null; avatar?: string | null;
};

// Días que le quedan de suscripción (0 = hoy es el último día; negativo = caducada). null = sin fecha de fin
function daysLeft(until?: string | null) {
  if (!until) return null;
  const t = new Date(); t.setHours(0, 0, 0, 0);
  return Math.round((parse(until).getTime() - t.getTime()) / DAY);
}
const longDate = (iso: string) => parse(iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });

function lastLabel(days: number | null) {
  if (days === null) return 'Sin entrenos';
  if (days <= 0) return 'Hoy';
  if (days === 1) return 'Ayer';
  return `Hace ${days} días`;
}

export default function ClientsScreen() {
  const wide = useWide();
  const router = useRouter();
  const [me, setMe] = useState<any>(null);
  const [clients, setClients] = useState<Client[]>([]);
  const [sessions, setSessions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState<number | null>(null);
  const [detail, setDetail] = useState<Client | null>(null);
  const [formClient, setFormClient] = useState<Client | null>(null);

  const today = new Date(); today.setHours(0, 0, 0, 0);
  const monday = new Date(today); monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
  const sunday = new Date(monday); sunday.setDate(monday.getDate() + 6);
  const from = new Date(today.getTime() - 30 * DAY);

  const load = async () => {
    try {
      const [u, users, a] = await Promise.all([
        getMe().catch(() => null),
        getUsers().catch(() => []),
        getClientAssignments(ymd(from < monday ? from : monday), ymd(sunday)).catch(() => []),
      ]);
      setMe(u);
      setClients((users ?? []).filter((x: any) => x.role !== 'admin'));
      setSessions(a ?? []);
    } finally { setLoading(false); setRefreshing(false); }
  };
  useFocusEffect(useCallback(() => { load(); }, []));

  const data = useMemo(() => {
    const todayS = ymd(today); const mondayS = ymd(monday); const sundayS = ymd(sunday);
    const week = sessions.filter(s => { const d = String(s.date).slice(0, 10); return d >= mondayS && d <= sundayS; });
    const perDay = [0, 0, 0, 0, 0, 0, 0];
    week.forEach(s => { if (stateOf(s) === 'completed') perDay[(parse(String(s.date)).getDay() + 6) % 7] += 1; });

    const byClient = new Map<number, { week: any[]; last: number | null }>();
    for (const c of clients) byClient.set(c.id, { week: [], last: null });
    for (const s of sessions) {
      const id = s.assigned_to?.id ?? s.assigned_to_id; const e = byClient.get(id); if (!e) continue;
      const d = String(s.date).slice(0, 10);
      if (d >= mondayS && d <= sundayS) e.week.push(s);
      if (stateOf(s) === 'completed' && d <= todayS) {
        const ago = Math.round((today.getTime() - parse(d).getTime()) / DAY);
        if (e.last === null || ago < e.last) e.last = ago;
      }
    }

    const active = clients.filter(c => c.status === 'active' && (daysLeft(c.subscription_until) ?? 0) >= 0);
    const pending = clients.filter(c => c.status === 'pending');
    const behind = active.filter(c => { const l = byClient.get(c.id)?.last; return l === null || (l ?? 0) > 2; });
    return {
      todayList: sessions.filter(s => String(s.date).slice(0, 10) === todayS),
      weekDone: week.filter(s => stateOf(s) === 'completed').length,
      weekTotal: week.length,
      perDay, byClient, active, pending, behind,
    };
  }, [clients, sessions]);

  const changeStatus = (c: Client, next: 'active' | 'suspended', months?: 1 | 2) => {
    const run = async () => {
      setBusy(c.id);
      try {
        const updated = await setUserStatus(c.id, next, months);
        setClients(prev => prev.map(x => (x.id === updated.id ? updated : x)));
        setDetail(d => (d && d.id === updated.id ? updated : d));
        if (months) notify('Suscripción guardada', `${updated.name} puede entrar hasta el ${longDate(updated.subscription_until)}.`);
      } catch (e: any) {
        notify('Error', e?.message ?? 'No se pudo cambiar el estado');
      } finally { setBusy(null); }
    };
    if (next === 'suspended') {
      const pending = c.status === 'pending';
      confirmAction(
        pending ? 'Rechazar alta' : 'Cancelar suscripción',
        `${c.name} no podrá entrar en la app hasta que la reactives desde su ficha.`,
        pending ? 'Rechazar' : 'Cancelar suscripción',
        run,
        true,
      );
    } else run();
  };

  if (loading) {
    return <View style={st.center}><ActivityIndicator size="large" color={Colors.accent} /></View>;
  }

  const q = query.trim().toLowerCase();
  const order: Record<string, number> = { pending: 0, active: 1, suspended: 2 };
  const list = clients
    .filter(c => !q || c.name.toLowerCase().includes(q) || c.email.toLowerCase().includes(q))
    .sort((a, b) => (order[a.status] ?? 3) - (order[b.status] ?? 3) || a.name.localeCompare(b.name));

  const statusOf = (c: Client): { label: string; tone: Tone } => {
    if (c.status === 'pending') return { label: 'Por aprobar', tone: 'lime' };
    if (c.status === 'suspended') return { label: 'Cancelado', tone: 'muted' };
    const left = daysLeft(c.subscription_until);
    if (left !== null && left < 0) return { label: 'Caducada', tone: 'bad' };
    if (left !== null && left <= 5) return { label: left === 0 ? 'Caduca hoy' : `Caduca en ${left} d`, tone: 'warn' };
    const l = data.byClient.get(c.id)?.last ?? null;
    if (l === null) return { label: 'Sin entrenos', tone: 'bad' };
    if (l <= 2) return { label: 'Al día', tone: 'ok' };
    return { label: `${l} días`, tone: l <= 5 ? 'warn' : 'bad' };
  };

  const dateText = new Date().toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
  const weekPct = data.weekTotal ? (data.weekDone / data.weekTotal) * 100 : 0;

  // ── Piezas ──
  const kpis = (
    <View style={[st.kpis, !wide && { flexWrap: 'wrap' }]}>
      <View style={[st.kpi, st.kpiLime, !wide && st.kpiHalf]}>
        <View style={st.kpiTop}><Text style={st.kpiLabel}>Clientes activos</Text><Users size={18} color={Colors.ink} /></View>
        <Text style={st.kpiValue}>{data.active.length}</Text>
        <Text style={st.kpiFoot}>{clients.length} en total</Text>
      </View>
      <View style={[st.kpi, !wide && st.kpiHalf]}>
        <View style={st.kpiTop}><Text style={st.kpiLabel}>Entrenos esta semana</Text><Dumbbell size={18} color={Colors.accent} /></View>
        <Text style={st.kpiValue}>{data.weekDone}<Text style={st.kpiValueSub}> / {data.weekTotal}</Text></Text>
        <View style={st.bar}><View style={[st.barFill, { width: `${weekPct}%` as any }]} /></View>
      </View>
      <View style={[st.kpi, !wide && st.kpiHalf]}>
        <View style={st.kpiTop}><Text style={st.kpiLabel}>Por aprobar</Text><UserPlus size={18} color={Colors.accent} /></View>
        <Text style={st.kpiValue}>{data.pending.length}</Text>
        <Text style={st.kpiFoot} numberOfLines={1}>{data.pending.map(c => firstName(c.name)).join(', ') || 'Nadie esperando'}</Text>
      </View>
      <View style={[st.kpi, !wide && st.kpiHalf]}>
        <View style={st.kpiTop}><Text style={st.kpiLabel}>Sin entrenar +2 días</Text><Clock size={18} color={Colors.error} /></View>
        <Text style={st.kpiValue}>{data.behind.length}</Text>
        <Text style={st.kpiFoot} numberOfLines={1}>{data.behind.map(c => firstName(c.name)).join(', ') || 'Todos al día'}</Text>
      </View>
    </View>
  );

  const chart = (
    <Card>
      <SectionTitle title="Entrenos hechos esta semana" />
      <BarChart
        values={data.perDay}
        labels={['L', 'M', 'X', 'J', 'V', 'S', 'D']}
        highlight={(new Date().getDay() + 6) % 7}
        height={wide ? 180 : 130}
      />
    </Card>
  );

  const todayCard = (
    <Card>
      <SectionTitle title="Hoy" action="Ver calendario" onAction={() => router.push('/(tabs)/calendar')} />
      {data.todayList.length === 0 ? (
        <Text style={st.muted}>No hay entrenos asignados para hoy.</Text>
      ) : data.todayList.map((s, i) => {
        // Hoy: "Completado" cuando apuntó todas las series; si no, "Sin registrar" (x/y series)
        const stt = stateOf(s);
        const tone: Tone = STATE_INFO[stt].tone;
        const label = stt === 'today' ? (s.sets_done ? `${s.sets_done}/${s.sets_total} series` : 'Sin registrar') : STATE_INFO[stt].label;
        return (
          <View key={s.id} style={[st.row, i > 0 && st.rowBorder]}>
            <Avatar name={s.assigned_to?.name} size={36} uri={clients.find(c => c.id === s.assigned_to?.id)?.avatar} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={st.rowName} numberOfLines={1}>{s.assigned_to?.name ?? 'Cliente'}</Text>
              <Text style={st.rowSub} numberOfLines={1}>{s.routine?.name ?? 'Rutina'}</Text>
            </View>
            <Pill label={label} tone={tone} />
          </View>
        );
      })}
    </Card>
  );

  const pendingCard = data.pending.length > 0 && (
    <Card tint="dashed">
      <SectionTitle title="Por aprobar" />
      {data.pending.map((c, i) => (
        <View key={c.id} style={[{ gap: 12, paddingVertical: 6 }, i > 0 && st.rowBorder]}>
          <View style={st.row}>
            <Avatar name={c.name} size={40} uri={c.avatar} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={st.rowName} numberOfLines={1}>{c.name}</Text>
              <Text style={st.rowSub} numberOfLines={1}>Quiere unirse al grupo · {c.email}</Text>
            </View>
          </View>
          <Text style={st.muted}>Acepta con 1 o 2 meses de suscripción:</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <PillButton small label="1 mes" loading={busy === c.id} onPress={() => changeStatus(c, 'active', 1)} style={{ flex: 1 }} />
            <PillButton small label="2 meses" disabled={busy === c.id} onPress={() => changeStatus(c, 'active', 2)} style={{ flex: 1 }} />
            <PillButton small variant="ghost" label="Rechazar" disabled={busy === c.id} onPress={() => changeStatus(c, 'suspended')} style={{ flex: 1 }} />
          </View>
        </View>
      ))}
    </Card>
  );

  const clientList = (
    <Card>
      <SectionTitle title="Tus clientes" />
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
      {list.length === 0 ? (
        <Text style={st.muted}>{clients.length === 0 ? 'Aún no tienes clientes. Cuando alguien se registre aparecerá aquí.' : 'No hay ningún cliente con ese nombre.'}</Text>
      ) : list.map((c, i) => {
        const info = data.byClient.get(c.id);
        const wk = info?.week ?? [];
        const stt = statusOf(c);
        return (
          <TouchableOpacity
            key={c.id}
            style={[st.row, { paddingVertical: 12 }, i > 0 && st.rowBorder]}
            onPress={() => setDetail(c)}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={`Ver la ficha de ${c.name}`}
          >
            <Avatar name={c.name} size={40} uri={c.avatar} />
            <View style={{ flex: 1, minWidth: 0, gap: 5 }}>
              <Text style={st.rowName} numberOfLines={1}>{c.name}</Text>
              {c.status === 'active' ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <View style={{ flexDirection: 'row', gap: 4 }}>
                    {(wk.length ? wk : [null, null, null]).slice(0, 6).map((s: any, j: number) => (
                      <View key={j} style={[st.seg, s && stateOf(s) === 'completed' && { backgroundColor: Colors.primary },
                        s && (stateOf(s) === 'missed' || stateOf(s) === 'partial') && { backgroundColor: '#FCA5A5' }]} />
                    ))}
                  </View>
                  <Text style={st.rowSub} numberOfLines={1}>{lastLabel(info?.last ?? null)}</Text>
                </View>
              ) : (
                <Text style={st.rowSub} numberOfLines={1}>{c.email}</Text>
              )}
            </View>
            <Pill label={stt.label} tone={stt.tone} />
            <ChevronRight size={16} color={Colors.textMuted} />
          </TouchableOpacity>
        );
      })}
    </Card>
  );

  const shortcuts = (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      {/* Asignar entrenos = elegir una rutina de la Librería y asignarla */}
      <TouchableOpacity style={st.shortcut} onPress={() => router.push({ pathname: '/(tabs)/library', params: { tab: 'rutinas' } })} accessibilityRole="button">
        <IconBox size={36}><Dumbbell size={18} color={Colors.ink} /></IconBox>
        <Text style={st.shortcutText}>Asignar entrenos</Text>
      </TouchableOpacity>
      <TouchableOpacity style={st.shortcut} onPress={() => router.push('/(tabs)/activity')} accessibilityRole="button">
        <IconBox size={36}><Activity size={18} color={Colors.ink} /></IconBox>
        <Text style={st.shortcutText}>Carreras y paseos</Text>
      </TouchableOpacity>
    </View>
  );

  const formsCard = (
    <Card>
      <SectionTitle title="Formularios" icon={<FileText size={18} color={Colors.accent} />} />
      <TrainerForms C={TRACK_C} />
    </Card>
  );

  return (
    <Screen refresh={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />}>
      <Header
        eyebrow={`${greeting()}, ${firstName(me?.name) || 'entrenadora'}`}
        title={wide ? 'Panel de clientes' : 'Tus clientes'}
        subtitle={dateText.charAt(0).toUpperCase() + dateText.slice(1) + ` · ${data.todayList.length} entrenos hoy`}
        right={<ProfileButton user={me} size={44} />}
      />
      {kpis}
      {wide ? (
        <View style={{ flexDirection: 'row', gap: 18, alignItems: 'flex-start', marginTop: 18 }}>
          <View style={{ flex: 3, gap: 18 }}>{chart}{clientList}</View>
          <View style={{ flex: 2, gap: 18 }}>{todayCard}{pendingCard}{shortcuts}{formsCard}</View>
        </View>
      ) : (
        <View style={{ gap: 16, marginTop: 16 }}>{pendingCard}{todayCard}{clientList}{shortcuts}{chart}{formsCard}</View>
      )}

      {/* Ficha del cliente: datos, suscripción, formularios y entrenos */}
      <Modal visible={!!detail} transparent animationType="slide" onRequestClose={() => setDetail(null)}>
        <View style={st.overlay}>
          <View style={[st.sheet, wide && { maxWidth: 640, alignSelf: 'center', width: '100%', borderRadius: 24, marginBottom: 40 }]}>
            {detail && (() => {
              const stt = statusOf(detail);
              const left = daysLeft(detail.subscription_until);
              const age = ageFrom(detail.birth_date);
              const isBusy = busy === detail.id;
              return (
                <>
                  <View style={st.sheetHead}>
                    <Avatar name={detail.name} size={48} uri={detail.avatar} />
                    <View style={{ flex: 1, gap: 4 }}>
                      <Text style={st.rowName} numberOfLines={2}>{detail.name}</Text>
                      <Pill label={stt.label} tone={stt.tone} />
                    </View>
                    <TouchableOpacity onPress={() => setDetail(null)} accessibilityRole="button" accessibilityLabel="Cerrar" style={st.close}>
                      <X size={20} color={Colors.ink} />
                    </TouchableOpacity>
                  </View>
                  <ScrollView contentContainerStyle={{ gap: 14, paddingBottom: 8 }}>
                    {/* Suscripción */}
                    <Card style={{ gap: 10 }}>
                      <Text style={st.blockTitle}>Suscripción</Text>
                      <Text style={st.muted}>
                        {detail.status === 'pending' ? 'Pendiente de aprobar.'
                          : detail.status === 'suspended' ? 'Cancelada: no puede entrar en la app.'
                          : left === null ? 'Activa, sin fecha de fin.'
                          : left < 0 ? `Caducó el ${longDate(detail.subscription_until!)}. No puede entrar hasta que la renueves.`
                          : `Activa hasta el ${longDate(detail.subscription_until!)} (${left === 0 ? 'hoy es el último día' : `quedan ${left} días`}).`}
                      </Text>
                      <Text style={st.small}>{detail.status === 'active' && (left === null || left >= 0) ? 'Renovar (se suma al final):' : 'Dar acceso durante:'}</Text>
                      <View style={{ flexDirection: 'row', gap: 8 }}>
                        <PillButton small label="1 mes" loading={isBusy} onPress={() => changeStatus(detail, 'active', 1)} style={{ flex: 1 }} />
                        <PillButton small label="2 meses" disabled={isBusy} onPress={() => changeStatus(detail, 'active', 2)} style={{ flex: 1 }} />
                      </View>
                      {detail.status !== 'suspended' && (
                        <TouchableOpacity onPress={() => changeStatus(detail, 'suspended')} disabled={isBusy} accessibilityRole="button" style={{ alignSelf: 'center', padding: 6 }}>
                          <Text style={st.danger}>{detail.status === 'pending' ? 'Rechazar alta' : 'Cancelar suscripción'}</Text>
                        </TouchableOpacity>
                      )}
                    </Card>

                    {/* Datos */}
                    <Card style={{ paddingVertical: 6 }}>
                      {[
                        ['Correo', detail.email],
                        ['Teléfono', detail.phone],
                        ['País', detail.country],
                        ['Ciudad', detail.city],
                        ['Nacimiento', detail.birth_date ? `${formatBirth(detail.birth_date)}${age !== null ? ` (${age} años)` : ''}` : null],
                      ].map(([k, v], i) => (
                        <View key={k as string} style={[st.infoRow, i > 0 && st.rowBorder]}>
                          <Text style={st.infoLabel}>{k}</Text>
                          <Text style={[st.infoValue, !v && { color: Colors.textMuted }]} numberOfLines={2}>{v || 'Sin indicar'}</Text>
                        </View>
                      ))}
                    </Card>

                    {detail.status !== 'pending' && (
                      <PillButton
                        variant="ghost"
                        label="Enviar mensaje"
                        icon={<MessageCircle size={17} color={Colors.ink} />}
                        onPress={() => { const id = detail.id; setDetail(null); router.push({ pathname: '/(tabs)/chat', params: { client: String(id) } }); }}
                      />
                    )}

                    {detail.status === 'active' && (
                      <PillButton
                        variant="ghost"
                        label="Enviar formulario"
                        icon={<FileText size={17} color={Colors.ink} />}
                        onPress={() => { setFormClient(detail); setDetail(null); }}
                      />
                    )}

                    {/* Entrenos con sus pesos y series */}
                    {detail.status !== 'pending' && (
                      <View>
                        <Text style={[st.blockTitle, { marginBottom: 8 }]}>Entrenos</Text>
                        <ClientTracking C={TRACK_C} clients={[detail]} autoOpenId={detail.id} hideHeader />
                      </View>
                    )}
                  </ScrollView>
                </>
              );
            })()}
          </View>
        </View>
      </Modal>

      <SendFormModal C={TRACK_C} client={formClient} onClose={() => setFormClient(null)} />
    </Screen>
  );
}

const st = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.background },
  muted: { fontSize: 13.5, fontFamily: Fonts.regular, color: Colors.textSecondary },
  kpis: { flexDirection: 'row', gap: 12 },
  kpi: { flex: 1, backgroundColor: Colors.surface, borderRadius: 22, padding: 16, gap: 6, minWidth: 0, shadowColor: '#2E3320', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.07, shadowRadius: 18, elevation: 2 },
  kpiHalf: { flexBasis: '46%' },
  kpiLime: { backgroundColor: Colors.primary },
  kpiTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  kpiLabel: { fontSize: 12.5, fontFamily: Fonts.semibold, color: Colors.ink, flexShrink: 1 },
  kpiValue: { fontSize: 30, fontFamily: Fonts.extrabold, color: Colors.ink, letterSpacing: -0.8 },
  kpiValueSub: { fontSize: 18, fontFamily: Fonts.bold, color: Colors.textSecondary },
  kpiFoot: { fontSize: 12, fontFamily: Fonts.regular, color: Colors.textSecondary },
  bar: { height: 8, borderRadius: 4, backgroundColor: '#EFF0EA', overflow: 'hidden', marginTop: 6 },
  barFill: { height: 8, borderRadius: 4, backgroundColor: Colors.primary },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  rowBorder: { borderTopWidth: 1, borderTopColor: Colors.border },
  rowName: { fontSize: 15, fontFamily: Fonts.bold, color: Colors.ink },
  rowSub: { fontSize: 12.5, fontFamily: Fonts.regular, color: Colors.textSecondary },
  seg: { width: 14, height: 5, borderRadius: 3, backgroundColor: '#E6E8DF' },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: Colors.background, borderRadius: 999, paddingHorizontal: 14, marginBottom: 6 },
  searchInput: { flex: 1, minHeight: 44, fontSize: 14.5, fontFamily: Fonts.regular, color: Colors.ink },
  shortcut: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: Colors.surface, borderRadius: 18, padding: 12 },
  shortcutText: { flex: 1, fontSize: 13.5, fontFamily: Fonts.bold, color: Colors.ink },
  overlay: { flex: 1, backgroundColor: 'rgba(22,24,29,0.35)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: Colors.background, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 18, maxHeight: '88%' },
  sheetHead: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 8 },
  blockTitle: { fontSize: 15, fontFamily: Fonts.bold, color: Colors.ink },
  small: { fontSize: 12.5, fontFamily: Fonts.semibold, color: Colors.textSecondary },
  danger: { fontSize: 13.5, fontFamily: Fonts.bold, color: Colors.error, textDecorationLine: 'underline' },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 11 },
  infoLabel: { fontSize: 13.5, fontFamily: Fonts.regular, color: Colors.textSecondary },
  infoValue: { flex: 1, textAlign: 'right', fontSize: 13.5, fontFamily: Fonts.semibold, color: Colors.ink },
  close: { width: 40, height: 40, borderRadius: 20, backgroundColor: Colors.surface, alignItems: 'center', justifyContent: 'center' },
});
