// Pantalla nueva "Progreso" (clientes): series hechas por día / semana / mes, kilos levantados,
// mejor marca, constancia del mes y mejores marcas por ejercicio.
// Usa datos que la app ya guarda (series registradas y entrenos asignados): no hace falta nada nuevo en el servidor.
import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { BarChart3, CalendarCheck, Check, Dumbbell, Layers, Trophy, X } from 'lucide-react-native';
import { getMyAssignments, getMyWorkoutLogs } from '../../services/api';
import { stateOf } from '../../services/workoutState';
import { Colors, Fonts } from '../../constants/colors';
import { Card, Header, IconBox, Screen, Segmented, SectionTitle, StatTile, BarChart, useWide } from '../../components/ui/kit';

type Period = 'week' | 'month' | 'year';
type Log = { assignment_id: number; kg: number; reps: number; date: string | null; exercise?: { id: number; name: string } | null };

const parse = (s: string) => { const [y, m, d] = s.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };

function mondayOf(d: Date) {
  const m = new Date(d); m.setHours(0, 0, 0, 0); m.setDate(m.getDate() - ((m.getDay() + 6) % 7)); return m;
}

export function formatKg(total: number) {
  if (total >= 1000) return `${(total / 1000).toFixed(1).replace('.', ',')} t`;
  return `${Math.round(total)} kg`;
}

export default function ProgressScreen() {
  const wide = useWide();
  const [period, setPeriod] = useState<Period>('week');
  const [logs, setLogs] = useState<Log[]>([]);
  const [assignments, setAssignments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = async () => {
    try {
      const [l, a] = await Promise.all([getMyWorkoutLogs().catch(() => []), getMyAssignments().catch(() => [])]);
      setLogs(l ?? []);
      setAssignments(a ?? []);
    } finally { setLoading(false); setRefreshing(false); }
  };
  // se recarga cada vez que se entra en la pestaña (por si acaba de terminar un entreno)
  useFocusEffect(useCallback(() => { load(); }, []));

  const today = new Date();

  // ── Barras y totales del periodo elegido ──
  const chart = useMemo(() => {
    let labels: string[]; let bucket: (d: Date) => number; let from: Date; let to: Date; let highlight: number;
    if (period === 'week') {
      from = mondayOf(today); to = new Date(from); to.setDate(from.getDate() + 7);
      labels = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
      bucket = d => (d.getDay() + 6) % 7;
      highlight = (today.getDay() + 6) % 7;
    } else if (period === 'month') {
      from = new Date(today.getFullYear(), today.getMonth(), 1);
      to = new Date(today.getFullYear(), today.getMonth() + 1, 1);
      const firstMon = mondayOf(from);
      const weeks = Math.ceil(((to.getTime() - firstMon.getTime()) / 86400000) / 7);
      labels = Array.from({ length: weeks }, (_, i) => `S${i + 1}`);
      bucket = d => Math.floor(((mondayOf(d).getTime() - firstMon.getTime()) / 86400000) / 7);
      highlight = bucket(today);
    } else {
      from = new Date(today.getFullYear(), 0, 1); to = new Date(today.getFullYear() + 1, 0, 1);
      labels = ['E', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
      bucket = d => d.getMonth();
      highlight = today.getMonth();
    }
    const values = labels.map(() => 0);
    let volume = 0; let best = 0; const sessions = new Set<number>();
    for (const l of logs) {
      if (!l.date) continue;
      const d = parse(l.date);
      if (d < from || d >= to) continue;
      const b = bucket(d);
      if (b >= 0 && b < values.length) values[b] += 1;
      volume += (l.kg || 0) * (l.reps || 0);
      best = Math.max(best, l.kg || 0);
      sessions.add(l.assignment_id);
    }
    return { labels, values, highlight, volume, best, sessions: sessions.size, total: values.reduce((a, b) => a + b, 0) };
  }, [logs, period]);

  // ── Constancia del mes: un círculo por cada entreno asignado ──
  const month = useMemo(() => {
    const y = today.getFullYear(); const m = today.getMonth();
    const list = assignments
      .filter(a => { const d = parse(String(a.date)); return d.getFullYear() === y && d.getMonth() === m; })
      .sort((a, b) => String(a.date).localeCompare(String(b.date)));
    const done = list.filter(a => stateOf(a) === 'completed').length;
    return {
      done,
      total: list.length,
      items: list.map(a => ({
        id: a.id,
        day: parse(String(a.date)).getDate(),
        state: ({ completed: 'done', declined: 'no', missed: 'missed', partial: 'missed', today: 'next', upcoming: 'next' } as const)[stateOf(a)],
      })),
    };
  }, [assignments]);

  // ── Mejor peso de cada ejercicio ──
  const records = useMemo(() => {
    const best = new Map<string, number>();
    for (const l of logs) {
      const name = l.exercise?.name; if (!name || !l.kg) continue;
      best.set(name, Math.max(best.get(name) ?? 0, l.kg));
    }
    return [...best.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  }, [logs]);

  if (loading) {
    return <View style={[st.center]}><ActivityIndicator size="large" color={Colors.accent} /></View>;
  }

  const periodWord = period === 'week' ? 'esta semana' : period === 'month' ? 'este mes' : 'este año';
  const monthName = today.toLocaleDateString('es-ES', { month: 'long' });

  const chartCard = (
    <Card>
      <View style={st.chartHead}>
        <View style={{ flex: 1 }}>
          <Text style={st.cardTitle}>Series completadas</Text>
          <Text style={st.cardSub}>{chart.total} {periodWord}</Text>
        </View>
        <IconBox size={38}><BarChart3 size={18} color={Colors.ink} /></IconBox>
      </View>
      <BarChart values={chart.values} labels={chart.labels} highlight={chart.highlight} height={wide ? 190 : 140} />
    </Card>
  );

  const tiles = (
    <View style={st.tiles}>
      <StatTile icon={<Dumbbell size={18} color={Colors.accent} />} value={String(chart.sessions)} label="entrenos" />
      <StatTile icon={<Layers size={18} color={Colors.accent} />} value={formatKg(chart.volume)} label="levantados" />
      <StatTile icon={<Trophy size={18} color={Colors.accent} />} value={`${chart.best} kg`} label="mejor marca" />
    </View>
  );

  const constancy = (
    <Card>
      <SectionTitle title="Tu constancia" icon={<CalendarCheck size={18} color={Colors.accent} />} />
      <Text style={st.cardSub}>
        {month.total === 0 ? `No tienes entrenos asignados en ${monthName}.` : `${month.done} de ${month.total} entrenos completados en ${monthName}`}
      </Text>
      <View style={st.dots}>
        {month.items.map(it => (
          <View key={it.id} style={{ alignItems: 'center', gap: 4 }}>
            <View style={[
              st.dot,
              it.state === 'done' && { backgroundColor: Colors.primary, borderColor: Colors.primary },
              it.state === 'missed' && { backgroundColor: '#FEE2E2', borderColor: '#FEE2E2' },   // no registrado
              it.state === 'no' && { backgroundColor: '#EFF0EA', borderColor: '#EFF0EA' },
            ]}>
              {it.state === 'done' && <Check size={16} color={Colors.ink} strokeWidth={3} />}
              {it.state === 'no' && <X size={14} color="#8A8D84" strokeWidth={3} />}
              {it.state === 'missed' && <X size={14} color="#991B1B" strokeWidth={3} />}
            </View>
            <Text style={st.dotDay}>{it.day}</Text>
          </View>
        ))}
      </View>
    </Card>
  );

  const recordsCard = (
    <Card>
      <SectionTitle title="Tus mejores marcas" icon={<Trophy size={18} color={Colors.accent} />} />
      {records.length === 0 ? (
        <Text style={st.cardSub}>Cuando apuntes tus series aparecerán aquí tus mejores pesos.</Text>
      ) : records.map(([name, kg], i) => (
        <View key={name} style={[st.recordRow, i > 0 && { borderTopWidth: 1, borderTopColor: Colors.border }]}>
          <Text style={st.recordPos}>{i + 1}</Text>
          <Text style={st.recordName} numberOfLines={1}>{name}</Text>
          <Text style={st.recordKg}>{kg} kg</Text>
        </View>
      ))}
    </Card>
  );

  return (
    <Screen refresh={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />}>
      <Header title="Tu progreso" subtitle="Lo que has conseguido, de un vistazo." />
      <View style={{ marginBottom: 16, maxWidth: 420 }}>
        <Segmented
          options={[{ key: 'week', label: 'Semanal' }, { key: 'month', label: 'Mensual' }, { key: 'year', label: 'Anual' }]}
          value={period}
          onChange={setPeriod}
        />
      </View>
      {wide ? (
        <View style={{ flexDirection: 'row', gap: 18, alignItems: 'flex-start' }}>
          <View style={{ flex: 3, gap: 16 }}>{chartCard}{tiles}</View>
          <View style={{ flex: 2, gap: 16 }}>{constancy}{recordsCard}</View>
        </View>
      ) : (
        <View style={{ gap: 16 }}>{chartCard}{tiles}{constancy}{recordsCard}</View>
      )}
    </Screen>
  );
}

const st = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.background },
  chartHead: { flexDirection: 'row', alignItems: 'center', marginBottom: 16 },
  cardTitle: { fontSize: 16, fontFamily: Fonts.bold, color: Colors.ink },
  cardSub: { fontSize: 13, fontFamily: Fonts.regular, color: Colors.textSecondary, marginTop: 2 },
  tiles: { flexDirection: 'row', gap: 10 },
  dots: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 14 },
  dot: { width: 32, height: 32, borderRadius: 16, borderWidth: 2, borderColor: Colors.primaryDark, alignItems: 'center', justifyContent: 'center' },
  dotDay: { fontSize: 10.5, fontFamily: Fonts.semibold, color: Colors.textSecondary },
  recordRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11 },
  recordPos: { width: 26, height: 26, borderRadius: 13, backgroundColor: Colors.primaryLight, textAlign: 'center', lineHeight: 26, fontFamily: Fonts.bold, fontSize: 12, color: Colors.ink, overflow: 'hidden' },
  recordName: { flex: 1, fontSize: 14.5, fontFamily: Fonts.semibold, color: Colors.ink },
  recordKg: { fontSize: 14.5, fontFamily: Fonts.extrabold, color: Colors.ink },
});
