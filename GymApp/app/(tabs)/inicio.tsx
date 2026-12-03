// Inicio (clientes): saludo con la foto de siempre, "Tu semana" con el anillo de progreso y el botón
// para empezar el entreno de hoy, el próximo entreno, accesos directos y (solo en el móvil) los pasos.
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator, Image, ImageBackground, Platform, RefreshControl, StyleSheet, Text,
  TouchableOpacity, View,
} from 'react-native';
import { Pedometer } from 'expo-sensors';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  Activity, BarChart3, CalendarDays, ChevronRight, Dumbbell, Footprints, Hourglass, Play, Trophy,
} from 'lucide-react-native';
import { getMe, getMyAssignments } from '../../services/api';
import { stateOf } from '../../services/workoutState';
import { ProfileButton, daysLeft } from '../../components/ProfileMenu';
import { TutorialTarget } from '../../components/Tutorial';
import { Colors, Fonts } from '../../constants/colors';
import {
  Avatar, Card, IconBox, Pill, PillButton, ProgressRing, Screen, SectionTitle, firstName, greeting, useWide,
} from '../../components/ui/kit';

const STEP_GOAL = 10000;
const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (s: string) => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
const exerciseCount = (a: any) => (a?.routine?.blocks ?? []).reduce((n: number, b: any) => n + (b.exercises?.length ?? 0), 0);

function dayText(d: Date) {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const diff = Math.round((d.getTime() - today.getTime()) / 86400000);
  if (diff === 0) return 'Hoy';
  if (diff === 1) return 'Mañana';
  const t = d.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'short' });
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export default function HomeScreen() {
  const router = useRouter();
  const wide = useWide();
  const [user, setUser] = useState<any>(null);
  const [assignments, setAssignments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [steps, setSteps] = useState<number | null>(null); // null = sin podómetro (web o simulador)

  const load = async () => {
    try {
      const [me, a] = await Promise.all([getMe().catch(() => null), getMyAssignments().catch(() => [])]);
      setUser(me);
      setAssignments(a ?? []);
    } finally { setLoading(false); setRefreshing(false); }
  };
  // se recarga al volver a la pestaña (p. ej. después de terminar un entreno)
  useFocusEffect(useCallback(() => { load(); }, []));

  // Pasos de hoy: solo en el móvil y si el teléfono tiene podómetro
  useEffect(() => {
    if (Platform.OS === 'web') return;
    let sub: { remove: () => void } | null = null;
    (async () => {
      try {
        if (!(await Pedometer.isAvailableAsync())) return;
        const start = new Date(); start.setHours(0, 0, 0, 0);
        const r = await Pedometer.getStepCountAsync(start, new Date());
        let base = r.steps;
        setSteps(base);
        sub = Pedometer.watchStepCount(x => setSteps(base + x.steps));
      } catch {}
    })();
    return () => sub?.remove();
  }, []);

  if (loading) {
    return <View style={s.center}><ActivityIndicator size="large" color={Colors.accent} /></View>;
  }

  const todayS = ymd(new Date());
  const monday = new Date(); monday.setHours(0, 0, 0, 0); monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  const sunday = new Date(monday); sunday.setDate(monday.getDate() + 6);
  const inWeek = assignments.filter(a => { const d = String(a.date).slice(0, 10); return d >= ymd(monday) && d <= ymd(sunday); });
  const weekDone = inWeek.filter(a => stateOf(a) === 'completed').length;
  const weekPct = inWeek.length ? (weekDone / inWeek.length) * 100 : 0;

  const todayList = assignments.filter(a => String(a.date).slice(0, 10) === todayS);
  // solo se puede registrar el entreno el mismo día (y mientras no esté completado)
  const todayOpen = todayList.find(a => stateOf(a) === 'today');
  const todayDone = todayList.some(a => stateOf(a) === 'completed') && !todayOpen;
  const next = assignments
    .filter(a => stateOf(a) === 'upcoming')
    .sort((a, b) => String(a.date).localeCompare(String(b.date)))[0];
  // "Este mes": solo los de este mes (los primeros días también llegan los del lunes del mes anterior)
  const monthDone = assignments.filter(a => String(a.date).slice(0, 7) === todayS.slice(0, 7) && stateOf(a) === 'completed').length;
  // Aviso cuando a la suscripción le queda una semana o menos
  const left = daysLeft(user?.subscription_until);
  const untilText = user?.subscription_until
    ? parse(user.subscription_until).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })
    : '';

  const weekCard = (
    <TutorialTarget id="inicio-semana">
    <Card>
      <SectionTitle
        title="Tu semana"
        icon={<BarChart3 size={18} color={Colors.accent} />}
      />
      <View style={s.weekRow}>
        <ProgressRing pct={weekPct} size={100} />
        <View style={s.vsep} />
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={s.weekBig}>{weekDone}<Text style={s.weekBigSub}> / {inWeek.length}</Text></Text>
          <Text style={s.muted}>{inWeek.length === 0 ? 'Sin entrenos esta semana' : 'entrenos hechos esta semana'}</Text>
          {todayDone && <Pill label="Entrenamiento completado" tone="ok" />}
        </View>
      </View>
      {todayOpen && (
        <PillButton
          label="Empezar entrenamiento"
          icon={<Play size={17} color={Colors.ink} fill={Colors.ink} />}
          onPress={() => router.push({ pathname: '/entreno/[id]', params: { id: String(todayOpen.id) } })}
          style={{ marginTop: 16 }}
        />
      )}
    </Card>
    </TutorialTarget>
  );

  const nextCard = (
    <TouchableOpacity
      activeOpacity={0.8}
      onPress={() => router.push('/(tabs)/calendar')}
      accessibilityRole="button"
    >
      <Card style={s.rowCard}>
        <IconBox size={48}><Dumbbell size={22} color={Colors.ink} /></IconBox>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.eyebrow}>{todayOpen ? 'Entrenamiento de hoy' : 'Próximo entrenamiento'}</Text>
          {todayOpen || next ? (
            <>
              <Text style={s.rowTitle} numberOfLines={1}>{(todayOpen ?? next).routine?.name ?? 'Rutina'}</Text>
              <Text style={s.muted}>{dayText(parse((todayOpen ?? next).date))} · {exerciseCount(todayOpen ?? next)} ejercicios</Text>
            </>
          ) : (
            <Text style={s.rowTitle}>Nada programado</Text>
          )}
        </View>
        <ChevronRight size={20} color={Colors.ink} />
      </Card>
    </TouchableOpacity>
  );

  const subWarning = left !== null && left >= 0 && left <= 7 && (
    <TouchableOpacity activeOpacity={0.85} onPress={() => router.push('/(tabs)/chat')} accessibilityRole="button">
      <Card style={[s.rowCard, s.warnCard]}>
        <IconBox size={44} tone="white"><Hourglass size={20} color="#92400E" /></IconBox>
        <View style={{ flex: 1 }}>
          <Text style={s.rowTitle}>
            {left === 0 ? 'Hoy termina tu suscripción' : `Tu suscripción termina en ${left} ${left === 1 ? 'día' : 'días'}`}
          </Text>
          <Text style={[s.muted, { color: '#78350F' }]}>
            {left === 0 ? 'Mañana ya no podrás entrar.' : `Último día: ${untilText}.`} Escribe a tu entrenadora para renovarla.
          </Text>
        </View>
        <ChevronRight size={20} color="#92400E" />
      </Card>
    </TouchableOpacity>
  );

  const banner = monthDone > 0 && (
    <Card tint="lime" style={s.rowCard}>
      <IconBox size={44} tone="white"><Trophy size={20} color={Colors.ink} /></IconBox>
      <View style={{ flex: 1 }}>
        <Text style={s.rowTitle}>¡{monthDone} {monthDone === 1 ? 'entreno' : 'entrenos'} este mes!</Text>
        <Text style={[s.muted, { color: '#3F4237' }]}>Tu esfuerzo da frutos. Sigue así.</Text>
      </View>
    </Card>
  );

  const shortcuts = (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <TouchableOpacity style={s.shortcut} onPress={() => router.push('/(tabs)/library')} accessibilityRole="button">
        <IconBox size={38}><Dumbbell size={18} color={Colors.ink} /></IconBox>
        <Text style={s.shortcutText}>Librería</Text>
      </TouchableOpacity>
      {/* Correr / caminar usa el GPS del móvil: en la web no aparece */}
      {Platform.OS !== 'web' && (
        <TouchableOpacity style={s.shortcut} onPress={() => router.push('/(tabs)/activity')} accessibilityRole="button">
          <IconBox size={38}><Activity size={18} color={Colors.ink} /></IconBox>
          <Text style={s.shortcutText}>Salir a correr</Text>
        </TouchableOpacity>
      )}
      <TouchableOpacity style={s.shortcut} onPress={() => router.push('/(tabs)/calendar')} accessibilityRole="button">
        <IconBox size={38}><CalendarDays size={18} color={Colors.ink} /></IconBox>
        <Text style={s.shortcutText}>Calendario</Text>
      </TouchableOpacity>
    </View>
  );

  const stepsCard = steps !== null && (
    <Card style={s.rowCard}>
      <IconBox size={48}><Footprints size={22} color={Colors.ink} /></IconBox>
      <View style={{ flex: 1, gap: 6 }}>
        <Text style={s.eyebrow}>Pasos hoy</Text>
        <Text style={s.rowTitle}>{steps.toLocaleString('es-ES')} <Text style={s.muted}>de {STEP_GOAL.toLocaleString('es-ES')}</Text></Text>
        <View style={s.bar}><View style={[s.barFill, { width: `${Math.min((steps / STEP_GOAL) * 100, 100)}%` as any }]} /></View>
      </View>
    </Card>
  );

  return (
    <Screen padded={false} refresh={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />}>
      <View style={wide ? { paddingHorizontal: 32, paddingTop: 28 } : undefined}>
      <ImageBackground
        source={require('../../assets/images/fondoInicio.webp')}
        style={[s.hero, wide && { borderRadius: 28 }]}
        imageStyle={wide ? { borderRadius: 28 } : { borderBottomLeftRadius: 28, borderBottomRightRadius: 28 }}
        resizeMode="cover"
      >
        <View style={[s.heroShade, wide && { borderRadius: 28 }]} />
        <View style={s.heroTop}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Image source={require('../../assets/images/logotipo.webp')} style={{ width: 28, height: 28 }} resizeMode="contain" />
            <Text style={s.brand}>Red de Vida</Text>
          </View>
          <TutorialTarget id="profile"><ProfileButton user={user} size={42} /></TutorialTarget>
        </View>
        <Text style={s.hello}>{greeting()}, {firstName(user?.name) || 'atleta'}</Text>
        <Text style={s.helloSub}>Sigue cuidando de ti,{'\n'}tu salud es tu mayor fuerza.</Text>
      </ImageBackground>
      </View>

      <View style={[s.body, wide && { paddingHorizontal: 32 }]}>
        {wide ? (
          <View style={{ flexDirection: 'row', gap: 18, alignItems: 'flex-start' }}>
            <View style={{ flex: 1, gap: 16 }}>{subWarning}{weekCard}{banner}</View>
            <View style={{ flex: 1, gap: 16 }}>{nextCard}{shortcuts}{stepsCard}</View>
          </View>
        ) : (
          <View style={{ gap: 16 }}>{subWarning}{weekCard}{nextCard}{banner}{stepsCard}{shortcuts}</View>
        )}
      </View>
    </Screen>
  );
}

const s = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: Colors.background },
  hero: { paddingHorizontal: 20, paddingTop: 14, paddingBottom: 64, overflow: 'hidden' },
  heroShade: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(246,247,242,0.55)', borderBottomLeftRadius: 28, borderBottomRightRadius: 28 },
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 22 },
  brand: { fontSize: 15, fontFamily: Fonts.bold, color: Colors.ink },
  hello: { fontSize: 28, fontFamily: Fonts.extrabold, color: Colors.ink, letterSpacing: -0.6 },
  helloSub: { fontSize: 14.5, fontFamily: Fonts.regular, color: '#3F4237', marginTop: 6, lineHeight: 21 },
  body: { paddingHorizontal: 18, marginTop: -44 },
  weekRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  vsep: { width: 1, alignSelf: 'stretch', backgroundColor: Colors.border },
  weekBig: { fontSize: 32, fontFamily: Fonts.extrabold, color: Colors.ink, letterSpacing: -0.8 },
  weekBigSub: { fontSize: 20, fontFamily: Fonts.bold, color: Colors.textSecondary },
  muted: { fontSize: 13, fontFamily: Fonts.regular, color: Colors.textSecondary },
  rowCard: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  warnCard: { backgroundColor: '#FEF3C7' },
  eyebrow: { fontSize: 12, fontFamily: Fonts.semibold, color: Colors.textSecondary },
  rowTitle: { fontSize: 16, fontFamily: Fonts.bold, color: Colors.ink },
  shortcut: { flex: 1, alignItems: 'center', gap: 8, backgroundColor: Colors.surface, borderRadius: 20, paddingVertical: 14, paddingHorizontal: 6 },
  shortcutText: { fontSize: 12.5, fontFamily: Fonts.bold, color: Colors.ink, textAlign: 'center' },
  bar: { height: 8, borderRadius: 4, backgroundColor: '#EFF0EA', overflow: 'hidden' },
  barFill: { height: 8, borderRadius: 4, backgroundColor: Colors.primary },
});
