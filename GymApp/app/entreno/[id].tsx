// "Entrenamiento de hoy" paso a paso (clientes): un ejercicio cada vez, se apunta el peso y las
// repeticiones de cada serie con "Serie hecha", luego hay un descanso con cuenta atrás.
// Las series se guardan al momento (las mismas que se pueden ver y corregir en el Calendario).
// Solo se puede registrar el MISMO día del entreno; al apuntar todas las series queda completado.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, ImageBackground, ScrollView, StyleSheet, Text, TextInput,
  TouchableOpacity, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Check, ChevronLeft, ChevronRight, History, Layers, MessageSquareText, Minus, Plus, SkipForward } from 'lucide-react-native';
import { getMyAssignments, getMyWorkoutLogs, saveExerciseSets } from '../../services/api';
import { setsText, stateOf } from '../../services/workoutState';
import { notify } from '../../services/ui';
import { Colors, Fonts, CardShadow } from '../../constants/colors';
import { Card, PillButton, ProgressRing, useWide } from '../../components/ui/kit';

const REST_SECONDS = 60;

type SetRow = { kg: string; reps: string; done: boolean };
type LastTime = { date: string | null; sets: { kg: number; reps: number }[] };
type Step = { exerciseId: number; name: string; muscle?: string; image?: string | null; sets: number; reps: number | null; rows: SetRow[]; last: LastTime | null };

const num = (t: string) => t.replace(',', '.').replace(/[^0-9.]/g, '');

// "La última vez": las series de este ejercicio en el entreno más reciente (sin contar el de hoy)
function lastTimeFor(logs: any[], exerciseId: number, currentAssignmentId: number): LastTime | null {
  const byAssignment = new Map<number, any[]>();
  for (const l of logs) {
    if (l.exercise_id !== exerciseId || l.assignment_id === currentAssignmentId) continue;
    byAssignment.set(l.assignment_id, [...(byAssignment.get(l.assignment_id) ?? []), l]);
  }
  let best: any[] | null = null;
  let bestAt = '';
  for (const list of byAssignment.values()) {
    const at = list.reduce((m, l) => (String(l.created_at) > m ? String(l.created_at) : m), '');
    if (at > bestAt) { bestAt = at; best = list; }
  }
  if (!best) return null;
  const sets = [...best]
    .sort((x, y) => (x.set_number ?? 1) - (y.set_number ?? 1))
    .map(l => ({ kg: Number(l.kg) || 0, reps: Number(l.reps) || 0 }));
  return { date: best[0]?.date ?? null, sets };
}

function shortDay(ymd: string | null) {
  if (!ymd) return '';
  const [y, m, d] = ymd.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });
}

export default function WorkoutScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const wide = useWide();
  const [loading, setLoading] = useState(true);
  const [assignment, setAssignment] = useState<any>(null);
  const [steps, setSteps] = useState<Step[]>([]);
  const [idx, setIdx] = useState(0);
  const [rest, setRest] = useState(0);
  const [saving, setSaving] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const [list, logs] = await Promise.all([getMyAssignments(), getMyWorkoutLogs().catch(() => [])]);
        const a = (list ?? []).find((x: any) => String(x.id) === String(id));
        setAssignment(a ?? null);
        if (!a) return;
        const built: Step[] = [];
        for (const b of a.routine?.blocks ?? []) {
          for (const be of b.exercises ?? []) {
            const done = (logs ?? [])
              .filter((l: any) => l.assignment_id === a.id && l.exercise_id === be.exercise.id)
              .sort((x: any, y: any) => (x.set_number ?? 1) - (y.set_number ?? 1));
            const planned = Math.max(be.sets ?? 3, done.length, 1);
            const last = lastTimeFor(logs ?? [], be.exercise.id, a.id);
            // Sin series hoy: el peso arranca con el de la última vez (serie a serie)
            const startKg = (i: number) => done.length
              ? String(done[done.length - 1].kg ?? '')
              : last?.sets.length ? String((last.sets[i] ?? last.sets[last.sets.length - 1]).kg || '') : '';
            const rows: SetRow[] = Array.from({ length: planned }, (_, i) => done[i]
              ? { kg: String(done[i].kg ?? ''), reps: String(done[i].reps ?? ''), done: true }
              : { kg: startKg(i), reps: be.reps != null ? String(be.reps) : '', done: false });
            built.push({ exerciseId: be.exercise.id, name: be.exercise.name, muscle: be.exercise.muscle_group, image: be.exercise.image_url, sets: be.sets ?? 3, reps: be.reps ?? null, rows, last });
          }
        }
        setSteps(built);
        const firstOpen = built.findIndex(s => s.rows.some(r => !r.done));
        setIdx(firstOpen === -1 ? 0 : firstOpen);
      } catch (e: any) {
        notify('No se pudo cargar el entreno', e?.message);
      } finally { setLoading(false); }
    })();
    return () => { if (timer.current) clearInterval(timer.current); };
  }, [id]);

  const startRest = () => {
    if (timer.current) clearInterval(timer.current);
    setRest(REST_SECONDS);
    timer.current = setInterval(() => {
      setRest(r => {
        if (r <= 1) { if (timer.current) clearInterval(timer.current); return 0; }
        return r - 1;
      });
    }, 1000);
  };
  const skipRest = () => { if (timer.current) clearInterval(timer.current); setRest(0); };

  const totals = useMemo(() => {
    const all = steps.reduce((n, s) => n + s.rows.length, 0);
    const done = steps.reduce((n, s) => n + s.rows.filter(r => r.done).length, 0);
    return { all, done };
  }, [steps]);

  if (loading) {
    return <View style={st.center}><ActivityIndicator size="large" color={Colors.accent} /></View>;
  }
  // Fuera de su día (o ya completado) no se puede registrar
  const state = assignment ? stateOf(assignment) : null;
  if (assignment && state !== 'today') {
    const [y, m, d] = String(assignment.date).slice(0, 10).split('-').map(Number);
    const day = new Date(y, m - 1, d).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
    const msg = state === 'completed'
      ? { title: 'Entrenamiento completado', text: 'Ya apuntaste todas las series de este entreno. ¡Buen trabajo!' }
      : state === 'upcoming'
        ? { title: 'Todavía no es el día', text: `Podrás apuntar los pesos el ${day}, el mismo día del entreno.` }
        : state === 'declined'
          ? { title: 'Avisaste de que no podías entrenar', text: 'Este entreno no se puede registrar.' }
          : { title: 'No entrenado · No registrado', text: 'Este entreno ya pasó. Los pesos solo se pueden apuntar el mismo día.' };
    return (
      <SafeAreaView style={st.safe}>
        <View style={[st.center, { padding: 24, gap: 12 }]}>
          <Text style={[st.title, { textAlign: 'center' }]}>{msg.title}</Text>
          <Text style={[st.small, { textAlign: 'center', fontSize: 15 }]}>{msg.text}</Text>
          {state === 'completed' ? (
            <PillButton label="Volver al inicio" icon={<Check size={18} color={Colors.ink} />} onPress={() => router.replace('/(tabs)/inicio')} />
          ) : (
            <PillButton label="Volver" onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/inicio'))} />
          )}
        </View>
      </SafeAreaView>
    );
  }
  if (!assignment || steps.length === 0) {
    return (
      <SafeAreaView style={st.safe}>
        <View style={[st.center, { padding: 24, gap: 16 }]}>
          <Text style={st.title}>{assignment ? 'Esta rutina no tiene ejercicios' : 'No encontramos este entreno'}</Text>
          <PillButton label="Volver" onPress={() => router.back()} />
        </View>
      </SafeAreaView>
    );
  }

  const step = steps[idx];
  const current = step.rows.findIndex(r => !r.done);
  const allDone = totals.done === totals.all;
  const editRow = (patch: Partial<SetRow>) => {
    setSteps(prev => prev.map((s, i) => i !== idx ? s : { ...s, rows: s.rows.map((r, j) => j === current ? { ...r, ...patch } : r) }));
  };
  const bump = (field: 'kg' | 'reps', delta: number) => {
    const r = step.rows[current]; if (!r) return;
    const v = Math.max(0, (Number(r[field]) || 0) + delta);
    editRow({ [field]: String(field === 'kg' ? Math.round(v * 10) / 10 : Math.round(v)) } as any);
  };

  const setDone = async () => {
    if (current === -1) return;
    const rows = step.rows.map((r, j) => j === current ? { ...r, done: true } : r);
    const sets = rows.filter(r => r.done).map(r => ({ kg: Number(r.kg) || 0, reps: parseInt(r.reps, 10) || 0 }));
    if (sets.some(s => s.kg > 1000 || s.reps > 1000)) { notify('Revisa los números', 'El peso y las repeticiones tienen que ser razonables.'); return; }
    setSaving(true);
    try {
      const result = await saveExerciseSets({ assignment_id: assignment.id, exercise_id: step.exerciseId, sets });
      if (result?.state) setAssignment((a: any) => ({ ...a, state: result.state, sets_done: result.sets_done, sets_total: result.sets_total }));
      if (result?.state === 'completed') notify('¡Entrenamiento completado!', 'Has apuntado todas las series. Tu entrenadora ya puede verlas.');
      const next = steps.map((s, i) => i === idx ? { ...s, rows } : s);
      // la siguiente serie arranca con el mismo peso
      const nextIdx = rows.findIndex(r => !r.done);
      if (nextIdx !== -1 && !rows[nextIdx].kg) rows[nextIdx] = { ...rows[nextIdx], kg: rows[current].kg };
      setSteps(next);
      if (nextIdx === -1 && idx < steps.length - 1) setIdx(idx + 1);
      if (next.some(s => s.rows.some(r => !r.done))) startRest();
    } catch (e: any) {
      notify('No se pudo guardar', e?.message ?? 'Comprueba tu conexión e inténtalo de nuevo.');
    } finally { setSaving(false); }
  };

  // Al guardar la última serie el servidor ya deja el entreno como completado
  const finish = () => {
    setFinishing(true);
    notify('¡Entrenamiento completado!', 'Buen trabajo. Tu entrenadora ya puede ver tus series.');
    router.replace('/(tabs)/inicio');
  };

  const row = current === -1 ? null : step.rows[current];
  const image = step.image ? { uri: step.image } : require('../../assets/images/pesas.webp');

  return (
    <SafeAreaView style={st.safe} edges={['top']}>
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <View style={[st.wrap, wide && { maxWidth: 560, paddingTop: 28 }]}>
          <View style={st.topRow}>
            <TouchableOpacity style={st.round} onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/inicio'))} accessibilityRole="button" accessibilityLabel="Volver">
              <ChevronLeft size={22} color={Colors.ink} />
            </TouchableOpacity>
          </View>

          <Text style={st.title}>Entrenamiento{'\n'}de <Text style={st.highlight}> hoy </Text></Text>
          <View style={st.metaRow}>
            <Layers size={15} color={Colors.textSecondary} />
            <Text style={st.meta}>{assignment.routine?.name ?? 'Rutina'} · {steps.length} ejercicios</Text>
          </View>

          {/* Nota que dejó la entrenadora al asignar el entreno */}
          {!!assignment.note?.trim() && (
            <Card style={st.noteCard}>
              <MessageSquareText size={18} color={Colors.accent} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={st.noteLabel}>Nota de tu entrenadora</Text>
                <Text style={st.noteText}>{assignment.note.trim()}</Text>
              </View>
            </Card>
          )}

          {/* Ejercicio actual */}
          <ImageBackground source={image} style={st.hero} imageStyle={{ borderRadius: 24 }} resizeMode="cover">
            <View style={st.heroShade} />
            <View style={st.heroBadge}><Text style={st.heroBadgeText}>Ejercicio {idx + 1} de {steps.length}</Text></View>
            <View style={{ gap: 4 }}>
              <Text style={st.heroName} numberOfLines={2}>{step.name}</Text>
              <Text style={st.heroSub}>{step.sets} series × {step.reps ?? '–'} reps{step.muscle ? ` · ${step.muscle}` : ''}</Text>
            </View>
          </ImageBackground>

          {/* Lo que hizo la última vez en este ejercicio */}
          <View style={st.lastRow}>
            <History size={15} color={Colors.textSecondary} />
            <Text style={st.lastText}>
              {step.last
                ? <>La última vez{step.last.date ? ` (${shortDay(step.last.date)})` : ''}: <Text style={st.lastStrong}>{setsText(step.last.sets)}</Text></>
                : 'Es la primera vez que apuntas este ejercicio.'}
            </Text>
          </View>

          {/* Descanso o siguiente serie */}
          <Card style={st.restCard}>
            <ProgressRing pct={rest > 0 ? (rest / REST_SECONDS) * 100 : 100} size={96} stroke={9}>
              <Text style={st.ringBig}>{rest > 0 ? `${rest}″` : row ? '¡Ya!' : '✓'}</Text>
              <Text style={st.ringSmall}>{rest > 0 ? 'Descanso' : row ? 'A por ella' : 'Hecho'}</Text>
            </ProgressRing>
            <View style={{ flex: 1, gap: 2 }}>
              {row ? (
                <>
                  <Text style={st.small}>{rest > 0 ? 'Siguiente serie' : 'Serie actual'}</Text>
                  <Text style={st.big}>{current + 1} <Text style={st.bigSub}>de {step.rows.length}</Text></Text>
                  <Text style={st.small}>{row.reps || '–'} reps · {row.kg || 0} kg</Text>
                </>
              ) : (
                <Text style={st.small}>Has hecho todas las series de este ejercicio.</Text>
              )}
              {rest > 0 && (
                <TouchableOpacity onPress={skipRest} style={st.skip} accessibilityRole="button">
                  <SkipForward size={14} color={Colors.accent} />
                  <Text style={st.skipText}>Saltar descanso</Text>
                </TouchableOpacity>
              )}
            </View>
          </Card>

          {/* Peso y repeticiones de la serie actual */}
          {row && (
            <View style={st.inputs}>
              {(['kg', 'reps'] as const).map(f => (
                <View key={f} style={st.inputBox}>
                  <Text style={st.inputLabel}>{f === 'kg' ? 'Peso (kg)' : 'Repeticiones'}</Text>
                  <View style={st.stepper}>
                    <TouchableOpacity style={st.stepBtn} onPress={() => bump(f, f === 'kg' ? -2.5 : -1)} accessibilityLabel={`Menos ${f}`}>
                      <Minus size={18} color={Colors.ink} />
                    </TouchableOpacity>
                    <TextInput
                      value={row[f]}
                      onChangeText={t => editRow({ [f]: f === 'kg' ? num(t) : t.replace(/[^0-9]/g, '') } as any)}
                      keyboardType={f === 'kg' ? 'decimal-pad' : 'number-pad'}
                      style={st.input}
                      placeholder="0"
                      placeholderTextColor={Colors.textMuted}
                      accessibilityLabel={f === 'kg' ? 'Kilos' : 'Repeticiones'}
                    />
                    <TouchableOpacity style={st.stepBtn} onPress={() => bump(f, f === 'kg' ? 2.5 : 1)} accessibilityLabel={`Más ${f}`}>
                      <Plus size={18} color={Colors.ink} />
                    </TouchableOpacity>
                  </View>
                </View>
              ))}
            </View>
          )}

          {/* Progreso total */}
          <View style={st.progressHead}>
            <Text style={st.progressLabel}>Tu progreso</Text>
            <Text style={st.progressCount}>{totals.done} / {totals.all} series</Text>
          </View>
          <View style={st.bar}><View style={[st.barFill, { width: `${totals.all ? (totals.done / totals.all) * 100 : 0}%` as any }]} /></View>

          {/* Series de este ejercicio */}
          <View style={st.chips}>
            {step.rows.map((r, j) => (
              <View key={j} style={[st.chip, r.done && { backgroundColor: Colors.primary }, j === current && { borderColor: Colors.ink }]}>
                <Text style={st.chipText}>{r.done ? `${r.kg || 0}×${r.reps || 0}` : `S${j + 1}`}</Text>
              </View>
            ))}
          </View>

          {allDone ? (
            <PillButton label="Terminar entrenamiento" icon={<Check size={18} color={Colors.ink} />} onPress={finish} loading={finishing} />
          ) : row ? (
            <PillButton label="Serie hecha" icon={<Check size={18} color={Colors.ink} />} onPress={setDone} loading={saving} />
          ) : (
            <PillButton label="Siguiente ejercicio" icon={<ChevronRight size={18} color={Colors.ink} />} onPress={() => setIdx(Math.min(idx + 1, steps.length - 1))} />
          )}

          <View style={st.navRow}>
            <TouchableOpacity disabled={idx === 0} onPress={() => setIdx(idx - 1)} style={[st.navBtn, idx === 0 && { opacity: 0.35 }]} accessibilityRole="button">
              <ChevronLeft size={16} color={Colors.ink} /><Text style={st.navText}>Anterior</Text>
            </TouchableOpacity>
            <TouchableOpacity disabled={idx === steps.length - 1} onPress={() => setIdx(idx + 1)} style={[st.navBtn, idx === steps.length - 1 && { opacity: 0.35 }]} accessibilityRole="button">
              <Text style={st.navText}>Siguiente</Text><ChevronRight size={16} color={Colors.ink} />
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.background },
  wrap: { width: '100%', alignSelf: 'center', paddingHorizontal: 18, paddingTop: 8, gap: 14 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between' },
  round: { width: 42, height: 42, borderRadius: 21, backgroundColor: Colors.surface, alignItems: 'center', justifyContent: 'center', ...CardShadow },
  title: { fontSize: 30, lineHeight: 36, fontFamily: Fonts.extrabold, color: Colors.ink, letterSpacing: -0.8 },
  highlight: { backgroundColor: Colors.primary },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: -6 },
  meta: { fontSize: 13.5, fontFamily: Fonts.regular, color: Colors.textSecondary },
  hero: { height: 190, borderRadius: 24, padding: 16, justifyContent: 'space-between', overflow: 'hidden' },
  heroShade: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(15,17,12,0.35)', borderRadius: 24 },
  heroBadge: { alignSelf: 'flex-start', backgroundColor: Colors.white, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  heroBadgeText: { fontSize: 12, fontFamily: Fonts.bold, color: Colors.ink },
  heroName: { fontSize: 24, fontFamily: Fonts.extrabold, color: Colors.white },
  heroSub: { fontSize: 13, fontFamily: Fonts.semibold, color: 'rgba(255,255,255,0.9)' },
  restCard: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  ringBig: { fontSize: 22, fontFamily: Fonts.extrabold, color: Colors.ink },
  ringSmall: { fontSize: 10.5, fontFamily: Fonts.semibold, color: Colors.textSecondary },
  small: { fontSize: 13, fontFamily: Fonts.regular, color: Colors.textSecondary },
  big: { fontSize: 30, fontFamily: Fonts.extrabold, color: Colors.ink, letterSpacing: -0.6 },
  bigSub: { fontSize: 16, fontFamily: Fonts.bold, color: Colors.textSecondary },
  skip: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 },
  skipText: { fontSize: 13, fontFamily: Fonts.bold, color: Colors.accent },
  inputs: { flexDirection: 'row', gap: 12 },
  inputBox: { flex: 1, gap: 6 },
  inputLabel: { fontSize: 12.5, fontFamily: Fonts.semibold, color: Colors.textSecondary },
  stepper: { flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.surface, borderRadius: 999, padding: 5, ...CardShadow },
  stepBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: Colors.primaryLight, alignItems: 'center', justifyContent: 'center' },
  input: { flex: 1, minWidth: 0, textAlign: 'center', fontSize: 20, fontFamily: Fonts.extrabold, color: Colors.ink, paddingVertical: 6 },
  progressHead: { flexDirection: 'row', justifyContent: 'space-between' },
  progressLabel: { fontSize: 13.5, fontFamily: Fonts.bold, color: Colors.ink },
  progressCount: { fontSize: 13, fontFamily: Fonts.semibold, color: Colors.textSecondary },
  bar: { height: 8, borderRadius: 4, backgroundColor: '#E8EAE1', overflow: 'hidden', marginTop: -6 },
  barFill: { height: 8, borderRadius: 4, backgroundColor: Colors.primary },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: Colors.surface, borderWidth: 1.5, borderColor: 'transparent' },
  chipText: { fontSize: 12.5, fontFamily: Fonts.bold, color: Colors.ink },
  navRow: { flexDirection: 'row', justifyContent: 'space-between' },
  noteCard: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, backgroundColor: Colors.primaryLight },
  noteLabel: { fontSize: 12, fontFamily: Fonts.bold, color: Colors.accent },
  noteText: { fontSize: 14.5, lineHeight: 20, fontFamily: Fonts.semibold, color: Colors.ink },
  lastRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginTop: -4, paddingHorizontal: 4 },
  lastText: { flex: 1, fontSize: 13.5, lineHeight: 19, fontFamily: Fonts.regular, color: Colors.textSecondary },
  lastStrong: { fontFamily: Fonts.bold, color: Colors.ink },
  navBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, padding: 8 },
  navText: { fontSize: 13.5, fontFamily: Fonts.semibold, color: Colors.ink },
});
