// Menú de perfil (opción C del rediseño): ya no hay pestaña "Perfil". Tocando tu foto
// (arriba en Inicio / Clientes, o abajo en el menú lateral del ordenador) se abre este panel
// con lo esencial y los enlaces a tus datos, los ajustes y cerrar sesión.
//   · En el móvil sale desde abajo (hoja).
//   · En el ordenador sale como una ventanita junto a la foto.
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View,
} from 'react-native';
import { useRouter } from 'expo-router';
import {
  CheckCircle2, ChevronRight, CirclePlay, Flame, Hourglass, LogOut, Mail, MessageCircle, UserRound, X,
} from 'lucide-react-native';
import { Colors, Fonts } from '../constants/colors';
import { deleteToken, getMyAssignments, getUsers, sendMeWeeklySummary } from '../services/api';
import { stateOf } from '../services/workoutState';
import { confirmAction, notify } from '../services/ui';
import { Avatar, IconBox, useWide } from './ui/kit';
import { startTutorial } from './Tutorial';

const DAY = 86400000;
const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (s: string) => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
const mondayOf = (d: Date) => { const m = new Date(d); m.setHours(0, 0, 0, 0); m.setDate(m.getDate() - ((m.getDay() + 6) % 7)); return m; };

// Días de suscripción que quedan (0 = hoy es el último; negativo = caducada; null = sin fecha)
export function daysLeft(until?: string | null) {
  if (!until) return null;
  const t = new Date(); t.setHours(0, 0, 0, 0);
  return Math.round((parse(until).getTime() - t.getTime()) / DAY);
}

// Racha: semanas seguidas (hacia atrás) en las que hizo todos los entrenos que tenía.
// La semana actual solo suma si ya los ha hecho todos; si aún le quedan, no rompe la racha.
// Las semanas sin entrenos asignados no cuentan ni rompen.
export function weekStreak(assignments: any[], today = new Date()) {
  const byWeek = new Map<string, any[]>();
  for (const a of assignments) {
    const w = ymd(mondayOf(parse(a.date)));
    byWeek.set(w, [...(byWeek.get(w) ?? []), a]);
  }
  const thisWeek = ymd(mondayOf(today));
  const weeks = [...byWeek.keys()].filter(w => w <= thisWeek).sort().reverse();
  let streak = 0;
  for (const w of weeks) {
    const st = byWeek.get(w)!.map(stateOf);
    const bad = st.some(s => s === 'missed' || s === 'partial');
    const done = st.filter(s => s === 'completed').length;
    const allDone = st.every(s => s === 'completed' || s === 'declined') && done > 0;
    if (w === thisWeek) {
      if (bad) return 0;
      if (allDone) streak++;
      continue;
    }
    if (!allDone) break;
    streak++;
  }
  return streak;
}

type Anchor = 'top-right' | 'bottom-left';

// ── La foto que abre el panel ──
export function ProfileButton({ user, size = 44, anchor = 'top-right', children }: {
  user: any; size?: number; anchor?: Anchor; children?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <TouchableOpacity
        onPress={() => setOpen(true)}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityLabel="Abrir mi perfil"
        hitSlop={6}
      >
        {children ?? <Avatar name={user?.name} size={size} uri={user?.avatar} />}
      </TouchableOpacity>
      <ProfilePanel user={user} visible={open} onClose={() => setOpen(false)} anchor={anchor} />
    </>
  );
}

// ── El panel ──
export function ProfilePanel({ user, visible, onClose, anchor = 'top-right' }: {
  user: any; visible: boolean; onClose: () => void; anchor?: Anchor;
}) {
  const router = useRouter();
  const wide = useWide();
  const isAdmin = user?.role === 'admin';
  const [data, setData] = useState<any>(null);
  const [sendingSummary, setSendingSummary] = useState(false);

  // Solo entrenadora: el resumen semanal llega solo cada lunes, pero se puede pedir cuando quiera
  const sendSummary = () => confirmAction(
    'Resumen semanal',
    'Te enviaremos ahora a tu correo el resumen de los últimos 7 días: quién ha entrenado (con pesos y repeticiones), quién ha faltado y quién lleva días sin aparecer.',
    'Enviar',
    async () => {
      setSendingSummary(true);
      try {
        const r = await sendMeWeeklySummary();
        notify('Resumen enviado', `Revisa tu correo (${r.email}). Si no lo ves, mira en spam.`);
      } catch (e: any) {
        notify('No se pudo enviar', e?.message ?? 'Inténtalo de nuevo en unos minutos');
      } finally {
        setSendingSummary(false);
      }
    },
  );

  // Se cargan los números cada vez que se abre (así siempre están al día)
  useEffect(() => {
    if (!visible || !user) return;
    let alive = true;
    setData(null);
    (async () => {
      try {
        if (isAdmin) {
          const all = (await getUsers()) ?? [];
          const clients = all.filter((u: any) => u.role !== 'admin');
          const valid = (c: any) => { const d = daysLeft(c.subscription_until); return d === null || d >= 0; };
          const active = clients.filter((c: any) => c.status === 'active' && valid(c));
          const expiring = active.filter((c: any) => { const d = daysLeft(c.subscription_until); return d !== null && d <= 7; });
          const pending = clients.filter((c: any) => c.status === 'pending');
          if (alive) setData({ active: active.length, pending: pending.length, expiring: expiring.length });
        } else {
          const a = (await getMyAssignments()) ?? [];
          const now = new Date();
          const monthKey = ymd(now).slice(0, 7);
          const inMonth = a.filter((x: any) => String(x.date).slice(0, 7) === monthKey);
          if (alive) setData({
            streak: weekStreak(a, now),
            monthDone: inMonth.filter((x: any) => stateOf(x) === 'completed').length,
            monthTotal: inMonth.length,
          });
        }
      } catch {
        if (alive) setData({});
      }
    })();
    return () => { alive = false; };
  }, [visible, user?.id]);

  // primero se cierra el panel y, ya cerrado, se cambia de pantalla
  const go = (path: any) => { onClose(); setTimeout(() => router.navigate(path), 50); };
  const logout = () => {
    onClose();
    confirmAction('Cerrar sesión', '¿Seguro que quieres salir?', 'Salir', async () => {
      await deleteToken();
      router.replace('/auth/login');
    }, true);
  };

  const left = daysLeft(user?.subscription_until);
  const monthName = new Date().toLocaleDateString('es-ES', { month: 'long' });

  const body = (
    <View style={{ gap: 12 }}>
      {/* Quién eres */}
      <View style={s.headRow}>
        <Avatar name={user?.name} size={52} uri={user?.avatar} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.name} numberOfLines={1}>{user?.name ?? ''}</Text>
          <Text style={s.muted} numberOfLines={1}>{isAdmin ? 'Entrenadora' : user?.email}</Text>
        </View>
        <TouchableOpacity onPress={onClose} style={s.close} accessibilityRole="button" accessibilityLabel="Cerrar" hitSlop={8}>
          <X size={18} color={Colors.ink} />
        </TouchableOpacity>
      </View>

      {!data ? (
        <View style={{ paddingVertical: 24 }}><ActivityIndicator color={Colors.accent} /></View>
      ) : isAdmin ? (
        // Entrenadora: resumen rápido
        <View style={s.row3}>
          <View style={[s.stat, { backgroundColor: Colors.primary }]}>
            <Text style={s.statN}>{data.active ?? '–'}</Text>
            <Text style={[s.statT, { color: '#3F4237' }]}>Activos</Text>
          </View>
          <View style={s.stat}>
            <Text style={s.statN}>{data.pending ?? '–'}</Text>
            <Text style={s.statT}>Por aprobar</Text>
          </View>
          <View style={s.stat}>
            <Text style={[s.statN, !!data.expiring && { color: Colors.warning }]}>{data.expiring ?? '–'}</Text>
            <Text style={s.statT}>Caducan en 7 días</Text>
          </View>
        </View>
      ) : (
        // Cliente: suscripción + racha + entrenos del mes
        <>
          <View style={s.sub}>
            <View style={{ flex: 1 }}>
              <Text style={s.subLabel}>Tu suscripción</Text>
              <Text style={s.subBig}>
                {left === null ? 'Sin fecha de fin'
                  : left < 0 ? 'Caducada'
                  : left === 0 ? 'Último día'
                  : `${left} ${left === 1 ? 'día' : 'días'}`}
              </Text>
              {left !== null && left >= 0 && (
                <Text style={s.subSmall}>Hasta el {parse(user.subscription_until).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })}</Text>
              )}
            </View>
            <Hourglass size={26} color={Colors.ink} />
          </View>
          <View style={s.row2}>
            <View style={s.statRow}>
              <IconBox size={34}><Flame size={17} color={Colors.accent} /></IconBox>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.statN2}>{data.streak ?? 0} sem.</Text>
                <Text style={s.statT}>Racha</Text>
              </View>
            </View>
            <View style={s.statRow}>
              <IconBox size={34}><CheckCircle2 size={17} color={Colors.accent} /></IconBox>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.statN2}>{data.monthDone ?? 0}/{data.monthTotal ?? 0}</Text>
                <Text style={s.statT} numberOfLines={1}>En {monthName}</Text>
              </View>
            </View>
          </View>
        </>
      )}

      {/* Enlaces */}
      <View style={s.list}>
        <Item icon={<UserRound size={18} color={Colors.ink} />} label="Mis datos y ajustes"
          sub="Foto, contraseña, avisos y privacidad" onPress={() => go('/(tabs)/profile')} />
        {isAdmin ? (
          <>
            <Item icon={<Hourglass size={18} color={Colors.ink} />} label="Suscripciones que caducan"
              onPress={() => go('/(tabs)/clients')} />
            <Item icon={sendingSummary ? <ActivityIndicator size="small" color={Colors.ink} /> : <Mail size={18} color={Colors.ink} />}
              label="Enviarme el resumen semanal" sub="Te llega solo cada lunes; pídelo cuando quieras"
              onPress={() => { if (!sendingSummary) sendSummary(); }} />
          </>
        ) : (
          <>
            <Item icon={<MessageCircle size={18} color={Colors.ink} />} label="Hablar con mi entrenadora" onPress={() => go('/(tabs)/chat')} />
            <Item icon={<CirclePlay size={18} color={Colors.ink} />} label="Ver tutorial de nuevo"
              sub="Repasa cómo funciona la app" onPress={() => { onClose(); setTimeout(startTutorial, 250); }} />
          </>
        )}
        <Item icon={<LogOut size={18} color={Colors.error} />} label="Cerrar sesión" danger onPress={logout} last />
      </View>
    </View>
  );

  return (
    <Modal visible={visible} transparent animationType={wide ? 'fade' : 'slide'} onRequestClose={onClose}>
      <Pressable style={[s.dim, wide && { backgroundColor: 'rgba(22,24,29,0.18)' }]} onPress={onClose} accessibilityLabel="Cerrar" />
      {wide ? (
        <View style={[s.pop, anchor === 'top-right' ? { top: 84, right: 32 } : { bottom: 96, left: 16 }]}>
          {body}
        </View>
      ) : (
        <View style={s.sheet}>
          <View style={s.grab} />
          <ScrollView bounces={false} contentContainerStyle={{ paddingBottom: 8 }}>{body}</ScrollView>
        </View>
      )}
    </Modal>
  );
}

function Item({ icon, label, sub, onPress, danger, last }: {
  icon: React.ReactNode; label: string; sub?: string; onPress: () => void; danger?: boolean; last?: boolean;
}) {
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.7} accessibilityRole="button"
      style={[s.item, !last && { borderBottomWidth: 1, borderBottomColor: Colors.border }]}>
      <View style={[s.itemIcon, danger && { backgroundColor: Colors.errorLight }]}>{icon}</View>
      <View style={{ flex: 1 }}>
        <Text style={[s.itemText, danger && { color: Colors.error }]}>{label}</Text>
        {!!sub && <Text style={s.muted}>{sub}</Text>}
      </View>
      {!danger && <ChevronRight size={18} color={Colors.textSecondary} />}
    </TouchableOpacity>
  );
}

const s = StyleSheet.create({
  dim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(22,24,29,0.4)' },
  sheet: {
    position: 'absolute', left: 0, right: 0, bottom: 0, maxHeight: '88%',
    backgroundColor: Colors.background, borderTopLeftRadius: 28, borderTopRightRadius: 28,
    paddingHorizontal: 16, paddingTop: 10, paddingBottom: 28,
  },
  grab: { width: 44, height: 5, borderRadius: 3, backgroundColor: '#CFD2C5', alignSelf: 'center', marginBottom: 12 },
  pop: {
    position: 'absolute', width: 370, backgroundColor: Colors.background, borderRadius: 22, padding: 16,
    shadowColor: '#14190A', shadowOffset: { width: 0, height: 24 }, shadowOpacity: 0.25, shadowRadius: 40, elevation: 12,
  },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  name: { fontSize: 17, fontFamily: Fonts.bold, color: Colors.ink },
  muted: { fontSize: 12.5, fontFamily: Fonts.regular, color: Colors.textSecondary },
  close: { width: 38, height: 38, borderRadius: 19, backgroundColor: Colors.white, alignItems: 'center', justifyContent: 'center' },
  sub: { flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.primary, borderRadius: 20, padding: 16 },
  subLabel: { fontSize: 12.5, fontFamily: Fonts.bold, color: Colors.ink },
  subBig: { fontSize: 26, fontFamily: Fonts.extrabold, color: Colors.ink, letterSpacing: -0.5, marginTop: 2 },
  subSmall: { fontSize: 12.5, fontFamily: Fonts.regular, color: '#3F4237' },
  row2: { flexDirection: 'row', gap: 10 },
  row3: { flexDirection: 'row', gap: 10 },
  stat: { flex: 1, backgroundColor: Colors.white, borderRadius: 18, padding: 12 },
  statRow: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: Colors.white, borderRadius: 18, padding: 12 },
  statN: { fontSize: 24, fontFamily: Fonts.extrabold, color: Colors.ink },
  statN2: { fontSize: 17, fontFamily: Fonts.extrabold, color: Colors.ink },
  statT: { fontSize: 11.5, fontFamily: Fonts.regular, color: Colors.textSecondary },
  list: { backgroundColor: Colors.white, borderRadius: 20, paddingHorizontal: 14 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 58, paddingVertical: 10 },
  itemIcon: { width: 36, height: 36, borderRadius: 12, backgroundColor: Colors.background, alignItems: 'center', justifyContent: 'center' },
  itemText: { fontSize: 14.5, fontFamily: Fonts.semibold, color: Colors.ink },
});
