import React, { useState, useEffect } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  Dimensions, SafeAreaView, ActivityIndicator,
  ImageBackground,
} from 'react-native';
import { useColorScheme } from '../../hooks/use-color-scheme';
import { Pedometer } from 'expo-sensors';
import Svg, { Circle, Line, Text as SvgText } from 'react-native-svg';
import { Colors, Fonts, CardShadow, ButtonShadow } from '../../constants/colors';
import { useRouter } from 'expo-router';
import { Flame, MapPin, Timer, Footprints, Dumbbell, ChevronRight, CalendarDays, BarChart3, Activity, Play } from 'lucide-react-native';
import { getMe, getMyAssignments } from '../../services/api';

const { width } = Dimensions.get('window');
const STEP_GOAL = 10000;

// ─── Anillo de progreso (como en la referencia) ───────────────────────────────
function ProgressRing({ pct, size = 108 }: { pct: number; size?: number }) {
  const stroke = 11;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(pct, 100));
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke="#EEF0E8" strokeWidth={stroke} fill="none" />
        <Circle
          cx={size / 2} cy={size / 2} r={r}
          stroke={Colors.primary} strokeWidth={stroke} fill="none" strokeLinecap="round"
          strokeDasharray={`${(c * p) / 100} ${c}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      <Text style={{ fontSize: 26, fontFamily: Fonts.extrabold, color: Colors.ink }}>
        {Math.round(p)}<Text style={{ fontSize: 15, fontFamily: Fonts.bold }}>%</Text>
      </Text>
    </View>
  );
}

// ─── Gráfica de barras semanal ────────────────────────────────────────────────
function WeekBarChart({ data, color }: { data: number[]; color: string }) {
  const H = 72;
  const W = width - 80;
  const max = Math.max(...data, 1);
  const barW = (W / 7) * 0.45;
  const gap = W / 7;
  const days = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
  const todayIdx = (new Date().getDay() + 6) % 7;

  return (
    <Svg width={W} height={H + 20}>
      {data.map((val, i) => {
        const barH = Math.max((val / max) * H, 4);
        const x = i * gap + gap / 2 - barW / 2;
        const y = H - barH;
        const isToday = i === todayIdx;
        return (
          <React.Fragment key={i}>
            <Line
              x1={x + barW / 2} y1={H} x2={x + barW / 2} y2={y}
              stroke={isToday ? color : color + '55'}
              strokeWidth={barW}
              strokeLinecap="round"
            />
            <SvgText
              x={x + barW / 2} y={H + 16}
              fontSize="10" fill={isToday ? Colors.ink : '#A3A69B'}
              textAnchor="middle" fontWeight={isToday ? '700' : '400'}
            >
              {days[i]}
            </SvgText>
          </React.Fragment>
        );
      })}
    </Svg>
  );
}

// ─── Tarjeta métrica (fila de 4) ──────────────────────────────────────────────
function MetricCard({
  icon, label, value, unit, color,
}: {
  icon: React.ReactNode; label: string; value: string; unit: string; color: string;
}) {
  const cardW = (width - 52) / 4;
  return (
    <View style={[mc.card, { width: cardW }]}>
      <View style={[mc.iconBox, { backgroundColor: color + '1F' }]}>
        {icon}
      </View>
      <Text style={mc.value}>{value}</Text>
      <Text style={[mc.unit, { color }]}>{unit}</Text>
      <Text style={mc.label}>{label}</Text>
    </View>
  );
}

const mc = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    ...CardShadow,
    padding: 10,
    alignItems: 'flex-start',
    gap: 2,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  value: { fontSize: 20, fontFamily: Fonts.extrabold, color: '#1B1D17' },
  unit:  { fontSize: 11, fontFamily: Fonts.bold, marginTop: -2 },
  label: { fontSize: 10, color: '#6B6E66', marginTop: 1 },
});

// ─── Pantalla principal ───────────────────────────────────────────────────────
export default function HomeScreen() {
  const router = useRouter();
  const isDark = useColorScheme() === 'dark';

  const [isPedometerAvailable, setIsPedometerAvailable] = useState(false);
  const [stepsToday, setStepsToday]   = useState(0);
  const [weeklySteps, setWeeklySteps] = useState<number[]>([0, 0, 0, 0, 0, 0, 0]);
  const [loading, setLoading]         = useState(true);
  const [user, setUser]               = useState<any>(null);
  const [assignments, setAssignments] = useState<any[]>([]);

  const calories    = Math.round(stepsToday * 0.04);
  const distanceKm  = (stepsToday * 0.762 / 1000).toFixed(2);
  const activeMin   = Math.round(stepsToday / 100);

  useEffect(() => { loadData(); setupPedometer(); }, []);

  const loadData = async () => {
    try {
      const [me, assign] = await Promise.all([getMe(), getMyAssignments()]);
      setUser(me);
      setAssignments(assign ?? []);
    } catch {}
    finally { setLoading(false); }
  };

  const setupPedometer = async () => {
    const available = await Pedometer.isAvailableAsync();
    setIsPedometerAvailable(available);
    if (!available) return;

    const now = new Date();
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    try {
      const result = await Pedometer.getStepCountAsync(start, now);
      setStepsToday(result.steps);
    } catch {}

    const weekly: number[] = [];
    for (let i = 6; i >= 0; i--) {
      const dayStart = new Date();
      dayStart.setDate(dayStart.getDate() - i);
      dayStart.setHours(0, 0, 0, 0);
      const dayEnd = new Date(dayStart);
      dayEnd.setHours(23, 59, 59, 999);
      try {
        const r = await Pedometer.getStepCountAsync(dayStart, dayEnd);
        weekly.push(r.steps);
      } catch { weekly.push(0); }
    }
    setWeeklySteps(weekly);

    Pedometer.watchStepCount(result => {
      setStepsToday(prev => prev + result.steps);
    });
  };

  const greeting = new Date().getHours() < 12
    ? 'Buenos días'
    : new Date().getHours() < 20
      ? 'Buenas tardes'
      : 'Buenas noches';
  const initials = String(user?.name ?? 'A').trim().split(/\s+/).slice(0, 2).map((w: string) => w[0]?.toUpperCase() ?? '').join('');

  const todayStr = new Date().toLocaleDateString('es-ES', {
    weekday: 'long', day: 'numeric', month: 'long',
  });
  const todayStrCap = todayStr.charAt(0).toUpperCase() + todayStr.slice(1);

  const todayAssignments = assignments.filter(a => {
    const d = new Date(a.date);
    return d.toDateString() === new Date().toDateString();
  });

  const upcomingAssignments = assignments
    .filter(a => new Date(a.date) >= new Date())
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
    .slice(0, 3);

  // Entrenos de esta semana (lunes a domingo): confirmados / asignados
  const monday = new Date(); monday.setHours(0, 0, 0, 0); monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  const nextMonday = new Date(monday); nextMonday.setDate(monday.getDate() + 7);
  const weekAssignments = assignments.filter(a => { const d = new Date(a.date); return d >= monday && d < nextMonday; });
  const weekTotal = weekAssignments.length;
  const weekDone = weekAssignments.filter(a => a.status === 'confirmed').length;
  const weekPct = weekTotal ? (weekDone / weekTotal) * 100 : 0;

  const totalWeekSteps = weeklySteps.reduce((a, b) => a + b, 0);
  const avgWeekSteps   = Math.round(totalWeekSteps / 7);

  if (loading) {
    return (
      <SafeAreaView style={[s.container, { backgroundColor: Colors.background }]}>
        <View style={s.center}>
          <ActivityIndicator size="large" color={Colors.accent} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={s.container}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: 40 }}
        showsVerticalScrollIndicator={false}
      >

        {/* ── Hero con fondo ── */}
        <ImageBackground
          source={require('../../assets/images/fondoInicio.webp')}
          style={s.hero}
          imageStyle={{ borderBottomLeftRadius: 28, borderBottomRightRadius: 28 }}
          resizeMode="cover"
        >
          {/* Overlay suave para legibilidad */}
          <View style={s.heroOverlay} />

          <View style={s.heroContent}>
            {/* Saludo + avatar */}
            <View style={s.heroTopRow}>
              <View style={{ flex: 1 }}>
                <Text style={s.greeting}>{greeting}</Text>
                <Text style={s.heroName}>{user?.name ?? 'Atleta'}</Text>
                <Text style={s.heroDate}>{todayStrCap}</Text>
              </View>
              <View style={s.avatarBox}>
                <Text style={s.avatarText}>{initials}</Text>
              </View>
            </View>

            {/* Podómetro: banner o card */}
            {!isPedometerAvailable ? (
              <View style={s.pedometerCard}>
                <View style={s.pedometerIconCircle}>
                  <Footprints size={28} color={Colors.ink} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.pedometerTitle}>Podómetro no disponible</Text>
                  <Text style={s.pedometerSub}>
                    El podómetro no está disponible en este dispositivo o simulador.{'\n'}Funcionará en un dispositivo físico.
                  </Text>
                </View>

              </View>
            ) : (
              <View style={s.stepsCard}>
                <View style={{ flex: 1 }}>
                  <Text style={s.stepsLabel}>Pasos hoy</Text>
                  <Text style={s.stepsValue}>{stepsToday.toLocaleString()}</Text>
                  <View style={s.stepsProgressBg}>
                    <View style={[s.stepsProgressFill, { width: `${Math.min((stepsToday / STEP_GOAL) * 100, 100)}%` as any }]} />
                  </View>
                  <Text style={s.stepsGoal}>Meta: {STEP_GOAL.toLocaleString()} · {Math.min(Math.round((stepsToday / STEP_GOAL) * 100), 100)}%</Text>
                </View>
                <Footprints size={34} color={Colors.primaryDark} />
              </View>
            )}
          </View>
        </ImageBackground>

        <View style={s.body}>

          {/* ── Tu semana: anillo de progreso + botón para empezar ── */}
          <View style={s.weekCard}>
            <View style={s.sectionHeader}>
              <BarChart3 size={16} color={Colors.accent} />
              <Text style={s.sectionTitle}>Tu semana</Text>
            </View>
            <View style={s.weekRow}>
              <ProgressRing pct={weekPct} />
              <View style={s.weekDivider} />
              <View style={{ flex: 1 }}>
                <Text style={s.weekBig}>
                  {weekDone}<Text style={s.weekBigSub}> / {weekTotal}</Text>
                </Text>
                <Text style={s.weekLbl}>
                  {weekTotal === 0 ? 'Sin entrenos esta semana' : 'entrenamientos confirmados'}
                </Text>
              </View>
            </View>
            {todayAssignments.length > 0 && (
              <TouchableOpacity style={s.startBtn} activeOpacity={0.85} onPress={() => router.push('/(tabs)/calendar')}>
                <Play size={18} color={Colors.ink} fill={Colors.ink} />
                <Text style={s.startBtnText}>Empezar entrenamiento</Text>
              </TouchableOpacity>
            )}
          </View>

          {/* ── Entrenamiento de hoy ── */}
          {todayAssignments.map((a, i) => (
            <TouchableOpacity key={i} style={s.routineToday} activeOpacity={0.8} onPress={() => router.push('/(tabs)/calendar')}>
              <View style={s.routineTodayIcon}>
                <Dumbbell size={22} color={Colors.ink} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.routineTodayEyebrow}>Entrenamiento de hoy</Text>
                <Text style={s.routineTodayName}>{a.routine?.name ?? 'Rutina asignada'}</Text>
                {a.note && <Text style={s.routineTodayNote}>{a.note}</Text>}
              </View>
              <ChevronRight size={20} color={Colors.ink} />
            </TouchableOpacity>
          ))}

          {/* ── Actividad de hoy — 4 métricas en fila ── */}
          <View style={s.section}>
            <View style={s.sectionHeader}>
              <Activity size={16} color={Colors.accent} />
              <Text style={s.sectionTitle}>Actividad de hoy</Text>
              <TouchableOpacity style={s.sectionLink}>
                <Text style={s.sectionLinkText}>Ver detalles ›</Text>
              </TouchableOpacity>
            </View>
            <View style={s.metricsRow}>
              <MetricCard icon={<Flame size={18} color="#C2410C" />}     label="Calorías"   value={calories.toString()}  unit="kcal"  color="#C2410C" />
              <MetricCard icon={<MapPin size={18} color="#4F46E5" />}    label="Distancia"  value={distanceKm}            unit="km"    color="#4F46E5" />
              <MetricCard icon={<Timer size={18} color="#15803D" />}     label="Min activo" value={activeMin.toString()}  unit="min"   color="#15803D" />
              <MetricCard icon={<Footprints size={18} color={Colors.accent} />} label="Pasos" value={stepsToday.toLocaleString()} unit="pasos" color={Colors.accent} />
            </View>
          </View>

          {/* ── Gráfica semanal ── */}
          <View style={s.section}>
            <View style={s.sectionHeader}>
              <BarChart3 size={16} color={Colors.accent} />
              <Text style={s.sectionTitle}>Pasos últimos 7 días</Text>
              <Text style={[s.sectionLinkText, { marginLeft: 'auto' }]}>
                Total: {totalWeekSteps.toLocaleString()}
              </Text>
            </View>
            <View style={s.chartCard}>
              <WeekBarChart data={weeklySteps} color={Colors.primary} />
              <View style={s.chartFooter}>
                <Text style={s.chartSub}>Media: {avgWeekSteps.toLocaleString()} pasos/día</Text>
              </View>
            </View>
          </View>

          {/* ── Próximas rutinas ── */}
          {upcomingAssignments.length > 0 && (
            <View style={s.section}>
              <View style={s.sectionHeader}>
                <CalendarDays size={16} color={Colors.accent} />
                <Text style={s.sectionTitle}>Próximas rutinas</Text>
                <TouchableOpacity style={{ marginLeft: 'auto' as any }}>
                  <Text style={s.sectionLinkText}>Ver todas ›</Text>
                </TouchableOpacity>
              </View>
              {upcomingAssignments.map((a, i) => {
                const d = new Date(a.date);
                const isToday = d.toDateString() === new Date().toDateString();
                return (
                  <TouchableOpacity key={i} style={s.assignRow} activeOpacity={0.75}>
                    <View style={[s.assignDateBox, { backgroundColor: isToday ? Colors.primary : Colors.primaryLight }]}>
                      <Text style={[s.assignDay, { color: isToday ? Colors.ink : Colors.accent }]}>
                        {d.getDate()}
                      </Text>
                      <Text style={[s.assignMonth, { color: isToday ? Colors.ink : Colors.accent }]}>
                        {d.toLocaleDateString('es-ES', { month: 'short' }).toUpperCase()}
                      </Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={s.assignName}>{a.routine?.name ?? 'Rutina'}</Text>
                      <Text style={s.assignMeta}>
                        18:00 · {a.routine?.blocks?.flatMap((b: any) => b.exercises ?? []).length ?? 0} ejercicios
                      </Text>
                    </View>
                    <View style={s.assignArrowBox}>
                      <ChevronRight size={20} color="#A3A69B" />
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}

        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

// ─── Estilos ──────────────────────────────────────────────────────────────────
const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },

  // Hero
  hero: {
    width: '100%',
    paddingBottom: 24,
  },
  heroOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(248,249,244,0.35)',
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
  },
  heroContent: {
    paddingHorizontal: 20,
    paddingTop: 16,
    gap: 16,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  greeting: {
    fontSize: 14,
    fontFamily: Fonts.semibold,
    color: Colors.accent,
    marginBottom: 2,
  },
  heroName: {
    fontSize: 30,
    fontFamily: Fonts.extrabold,
    color: '#1B1D17',
    letterSpacing: -0.5,
  },
  heroDate: {
    fontSize: 13,
    color: '#6B6E66',
    marginTop: 3,
  },
  avatarBox: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: Colors.primaryMid,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: '#FFFFFF',
  },
  avatarText: { fontSize: 20, fontFamily: Fonts.extrabold, color: Colors.ink },

  // Podómetro no disponible
  pedometerCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    ...CardShadow,
  },
  pedometerIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: Colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pedometerTitle: {
    fontSize: 14,
    fontFamily: Fonts.bold,
    color: '#1B1D17',
    marginBottom: 4,
  },
  pedometerSub: {
    fontSize: 12,
    color: '#6B6E66',
    lineHeight: 17,
  },
  pedometerArrow: {
    fontSize: 22,
    color: '#D9DCCF',
    fontWeight: '300',
  },

  // Pasos disponible
  stepsCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    ...CardShadow,
  },
  stepsLabel: { fontSize: 11, fontFamily: Fonts.bold, color: Colors.accent, letterSpacing: 0.5, marginBottom: 4 },
  stepsValue: { fontSize: 28, fontFamily: Fonts.extrabold, color: '#1B1D17', marginBottom: 8 },
  stepsProgressBg: {
    height: 6, backgroundColor: Colors.primaryLight,
    borderRadius: 99, overflow: 'hidden', marginBottom: 6,
  },
  stepsProgressFill: {
    height: '100%', backgroundColor: Colors.primary, borderRadius: 999,
  },
  stepsGoal: { fontSize: 11, color: '#6B6E66' },

  // Body
  body: { padding: 20, gap: 8 },

  // Section
  section: { gap: 10, marginBottom: 4 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  sectionIcon: { fontSize: 14 },
  sectionTitle: { fontSize: 15, fontFamily: Fonts.bold, color: '#1B1D17' },
  sectionLink: { marginLeft: 'auto' as any },
  sectionLinkText: { fontSize: 13, color: Colors.accent, fontFamily: Fonts.semibold,},

  // Rutina de hoy
  routineToday: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 16,
    ...CardShadow,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginBottom: 8,
  },
  routineTodayIcon: {
    width: 52, height: 52, borderRadius: 16,
    backgroundColor: Colors.primaryLight,
    alignItems: 'center', justifyContent: 'center',
  },
  routineTodayEyebrow: { fontSize: 12, fontFamily: Fonts.semibold, color: Colors.textSecondary, marginBottom: 2 },
  routineTodayName: { fontSize: 16, fontFamily: Fonts.bold, color: Colors.ink },
  routineTodayNote: { fontSize: 12, fontFamily: Fonts.regular, color: Colors.textSecondary, marginTop: 2 },

  // Tu semana
  weekCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 18,
    gap: 16,
    marginBottom: 12,
    ...CardShadow,
  },
  weekRow: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  weekDivider: { width: 1, alignSelf: 'stretch', backgroundColor: Colors.border },
  weekBig: { fontSize: 34, fontFamily: Fonts.extrabold, color: Colors.ink },
  weekBigSub: { fontSize: 22, fontFamily: Fonts.bold, color: Colors.ink },
  weekLbl: { fontSize: 13, fontFamily: Fonts.regular, color: Colors.textSecondary, marginTop: 2 },
  startBtn: {
    backgroundColor: Colors.primary,
    borderRadius: 999,
    paddingVertical: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    ...ButtonShadow,
  },
  startBtnText: { fontSize: 16, fontFamily: Fonts.bold, color: Colors.ink },

  // 4 métricas en fila
  metricsRow: {
    flexDirection: 'row',
    gap: 8,
  },

  // Gráfica
  chartCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    ...CardShadow,
    padding: 16,
    alignItems: 'center',
    gap: 10,
  },
  chartFooter: { flexDirection: 'row', justifyContent: 'space-between', width: '100%' },
  chartSub: { fontSize: 12, color: '#6B6E66' },

  // Próximas rutinas
  assignRow: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    ...CardShadow,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  assignDateBox: {
    width: 48, height: 48,
    borderRadius: 12,
    alignItems: 'center', justifyContent: 'center',
  },
  assignDay:   { fontSize: 18, fontFamily: Fonts.extrabold,},
  assignMonth: { fontSize: 10, fontFamily: Fonts.bold, textTransform: 'uppercase' },
  assignName:  { fontSize: 14, fontFamily: Fonts.bold, color: '#1B1D17' },
  assignMeta:  { fontSize: 12, color: '#6B6E66', marginTop: 2 },
  assignArrowBox: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  assignIcon: { fontSize: 22 },
  assignArrow: { fontSize: 20, color: '#D9DCCF', fontWeight: '300' },
});