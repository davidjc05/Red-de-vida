// Tutorial de bienvenida para clientes (estilo B: globos que señalan cada apartado).
//   · Sale solo la primera vez que un cliente entra (se guarda en el dispositivo que ya lo vio).
//   · Se puede volver a ver desde el panel de perfil: «Ver tutorial de nuevo».
// La app se ve de fondo, oscurecida, y se ilumina el botón del que se habla.
//
// Cómo sabe dónde está cada botón: las piezas que se señalan van envueltas en <TutorialTarget id="…">.
// Al llegar a cada paso, se mide dónde está esa pieza en la pantalla y se dibuja el hueco y el globo.
import React, { useEffect, useRef, useState } from 'react';
import { StyleProp, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View, ViewStyle } from 'react-native';
import { ArrowRight, Leaf } from 'lucide-react-native';
import { ButtonShadow, Colors, Fonts } from '../constants/colors';
import { storage } from '../services/storage';
import { firstName } from './ui/kit';

// ── Piezas que se pueden señalar ──
// (cualquier vista que se pueda medir en pantalla)
type Measurable = { measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) => void };
const targets = new Map<string, React.RefObject<Measurable | null>>();

export function TutorialTarget({ id, children, style }: { id: string; children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const ref = useRef<any>(null);
  useEffect(() => {
    targets.set(id, ref);
    return () => { if (targets.get(id) === ref) targets.delete(id); };
  }, [id]);
  return <View ref={ref} collapsable={false} style={style}>{children}</View>;
}

// ── Volver a abrirlo desde cualquier sitio (el panel de perfil) ──
const listeners = new Set<() => void>();
export function startTutorial() { listeners.forEach(f => f()); }
function onTutorialStart(f: () => void) { listeners.add(f); return () => { listeners.delete(f); }; }

// ── ¿Ya lo ha visto? (se recuerda por usuario en este dispositivo) ──
const seenKey = (userId: any) => `tutorial_visto_${userId}`;
async function wasSeen(userId: any) {
  try { return (await storage.getItem(seenKey(userId))) === '1'; } catch { return true; }
}
async function markSeen(userId: any) {
  try { await storage.setItem(seenKey(userId), '1'); } catch {}
}

// ── Los pasos ──
type Step = { targets: string[]; title: string; text: string };
const STEPS: Step[] = [
  {
    targets: ['inicio-semana'], title: 'Tu semana',
    text: 'Aquí ves cuántos entrenos llevas esta semana. El día que te toque entrenar, pulsa «Empezar entrenamiento» para apuntar tus pesos.',
  },
  {
    targets: ['tab-calendar'], title: 'Calendario',
    text: 'Tus entrenos día a día. Los pesos se apuntan solo el día del entreno: al terminar verás «Entrenamiento completado», y si pasa el día sin apuntarlos queda «No registrado».',
  },
  {
    targets: ['tab-library'], title: 'Librería',
    text: 'Todos los ejercicios con su explicación, para que sepas hacerlos bien.',
  },
  {
    targets: ['tab-chat'], title: 'Chat',
    text: 'Escribe a tu entrenadora si tienes dudas o alguna molestia.',
  },
  {
    targets: ['profile-side', 'profile'], title: 'Tu perfil',
    text: 'Toca tu foto para ver tu suscripción y tus datos. Desde ahí puedes volver a ver este tutorial cuando quieras.',
  },
];

type Rect = { x: number; y: number; w: number; h: number };
const PAD = 6;          // margen del hueco iluminado alrededor de la pieza
const DIM = 'rgba(20,22,16,0.62)';

// ── El tutorial en sí. Va encima de todas las pestañas (en app/(tabs)/_layout.tsx) ──
export function TutorialOverlay({ user, goHome }: { user: any; goHome: () => void }) {
  const isClient = !!user && user.role !== 'admin';
  // null = cerrado · -1 = bienvenida · 0..4 = pasos
  const [step, setStep] = useState<number | null>(null);
  const [rect, setRect] = useState<Rect | null>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const rootRef = useRef<any>(null);
  const { width, height } = useWindowDimensions();

  // La primera vez que entra un cliente
  useEffect(() => {
    if (!isClient) return;
    let alive = true;
    wasSeen(user.id).then(seen => {
      if (alive && !seen) setTimeout(() => alive && setStep(-1), 700);
    });
    return () => { alive = false; };
  }, [isClient, user?.id]);

  // «Ver tutorial de nuevo»: se vuelve a Inicio y empieza desde el principio
  useEffect(() => onTutorialStart(() => {
    goHome();
    setTimeout(() => setStep(-1), 400);
  }), [goHome]);

  // Medir dónde está la pieza del paso actual (se reintenta un poco por si la pantalla aún está cargando)
  useEffect(() => {
    setRect(null);
    if (step === null || step < 0) return;
    let alive = true;
    let tries = 0;
    const measure = () => {
      if (!alive) return;
      const ids = STEPS[step].targets;
      const ref = ids.map(id => targets.get(id)).find(r => r?.current);
      const root: Measurable | null = rootRef.current;
      if (!ref?.current || !root) {
        if (++tries < 12) setTimeout(measure, 250);
        return;
      }
      root.measureInWindow((ox, oy, ow, oh) => {
        ref.current?.measureInWindow((x, y, w, h) => {
          if (!alive) return;
          setBox({ w: ow, h: oh });
          if (w > 0 && h > 0) setRect({ x: x - ox, y: y - oy, w, h });
          else if (++tries < 12) setTimeout(measure, 250);
        });
      });
    };
    const t = setTimeout(measure, 80);
    return () => { alive = false; clearTimeout(t); };
  }, [step, width, height]);

  if (!isClient || step === null) return null;

  const close = () => { setStep(null); markSeen(user.id); };
  const next = () => (step >= STEPS.length - 1 ? close() : setStep(step + 1));

  // ── Bienvenida ──
  if (step < 0) {
    return (
      <View ref={rootRef} style={[StyleSheet.absoluteFill, s.center, { backgroundColor: DIM }]}>
        <View style={[s.bubble, { width: Math.min(340, width - 32), alignItems: 'center' }]}>
          <View style={s.leaf}><Leaf size={32} color={Colors.ink} /></View>
          <Text style={[s.title, { textAlign: 'center' }]}>¡Hola, {firstName(user?.name) || 'atleta'}! 👋</Text>
          <Text style={[s.text, { textAlign: 'center' }]}>¿Te enseñamos la app? Son {STEPS.length} pasos cortitos.</Text>
          <View style={[s.foot, { justifyContent: 'center', gap: 10 }]}>
            <TouchableOpacity onPress={close} style={s.ghost} accessibilityRole="button">
              <Text style={s.btnText}>Ahora no</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setStep(0)} style={s.btn} accessibilityRole="button">
              <Text style={s.btnText}>Empezar</Text><ArrowRight size={17} color={Colors.ink} />
            </TouchableOpacity>
          </View>
        </View>
      </View>
    );
  }

  // ── Pasos con globo ──
  const st = STEPS[step];
  const last = step === STEPS.length - 1;
  const W = box.w || width;
  const H = box.h || height;
  const bw = Math.min(340, W - 32);

  // Hueco iluminado (con un poco de margen) y dónde va el globo
  // (sin salirse de la pantalla, para que el borde lima se vea entero)
  let hole: Rect | null = null;
  if (rect) {
    const x1 = Math.max(4, rect.x - PAD), y1 = Math.max(4, rect.y - PAD);
    const x2 = Math.min(W - 4, rect.x + rect.w + PAD), y2 = Math.min(H - 4, rect.y + rect.h + PAD);
    if (x2 > x1 && y2 > y1) hole = { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
  }
  let bubblePos: ViewStyle = { left: (W - bw) / 2, top: H / 3 };
  let arrow: ViewStyle | null = null;
  if (hole) {
    const cx = hole.x + hole.w / 2;
    const sideMenu = hole.x + hole.w < 320 && W >= 700;      // menú lateral del ordenador → globo a la derecha
    if (sideMenu) {
      const top = Math.max(16, Math.min(hole.y - 16, H - 260));
      bubblePos = { left: hole.x + hole.w + 18, top };
      arrow = { left: -8, top: Math.max(18, hole.y + hole.h / 2 - top - 8) };
    } else {
      const left = Math.max(16, Math.min(cx - bw / 2, W - bw - 16));
      const ax = Math.max(20, Math.min(cx - left - 8, bw - 36));
      const below = H - (hole.y + hole.h) > hole.y;           // ¿hay más sitio debajo que encima?
      if (below) {
        bubblePos = { left, top: hole.y + hole.h + 14 };
        arrow = { left: ax, top: -8 };
      } else {
        bubblePos = { left, bottom: H - hole.y + 14 };
        arrow = { left: ax, bottom: -8 };
      }
    }
  }

  return (
    <View ref={rootRef} style={StyleSheet.absoluteFill}>
      {hole ? (
        <>
          {/* cuatro trozos oscuros alrededor del hueco */}
          <View style={[s.dim, { left: 0, top: 0, right: 0, height: Math.max(0, hole.y) }]} />
          <View style={[s.dim, { left: 0, top: hole.y + hole.h, right: 0, bottom: 0 }]} />
          <View style={[s.dim, { left: 0, top: hole.y, width: Math.max(0, hole.x), height: hole.h }]} />
          <View style={[s.dim, { left: hole.x + hole.w, top: hole.y, right: 0, height: hole.h }]} />
          <View style={[s.ring, { left: hole.x - 3, top: hole.y - 3, width: hole.w + 6, height: hole.h + 6 }]} />
        </>
      ) : (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: DIM }]} />
      )}

      <View style={[s.bubble, { position: 'absolute', width: bw }, bubblePos]}>
        {arrow && <View style={[s.arrow, arrow]} />}
        <Text style={s.count}>{step + 1} DE {STEPS.length}</Text>
        <Text style={s.title}>{st.title}</Text>
        <Text style={s.text}>{st.text}</Text>
        <View style={s.foot}>
          {last ? <View /> : (
            <TouchableOpacity onPress={close} hitSlop={8} accessibilityRole="button">
              <Text style={s.skip}>Saltar</Text>
            </TouchableOpacity>
          )}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            {step > 0 && (
              <TouchableOpacity onPress={() => setStep(step - 1)} style={s.back} accessibilityRole="button">
                <Text style={s.skip}>Atrás</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity onPress={next} style={s.btn} accessibilityRole="button">
              <Text style={s.btnText}>{last ? '¡Listo!' : 'Siguiente'}</Text>
              <ArrowRight size={17} color={Colors.ink} />
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  dim: { position: 'absolute', backgroundColor: DIM },
  ring: { position: 'absolute', borderRadius: 12, borderWidth: 3, borderColor: Colors.primary },
  bubble: {
    backgroundColor: Colors.white, borderRadius: 22, padding: 18,
    shadowColor: '#000', shadowOffset: { width: 0, height: 16 }, shadowOpacity: 0.25, shadowRadius: 40, elevation: 12,
  },
  arrow: { position: 'absolute', width: 16, height: 16, backgroundColor: Colors.white, transform: [{ rotate: '45deg' }] },
  leaf: {
    width: 68, height: 68, borderRadius: 34, backgroundColor: Colors.primary,
    alignItems: 'center', justifyContent: 'center', marginBottom: 12,
  },
  count: { fontSize: 12, fontFamily: Fonts.extrabold, color: Colors.accent, letterSpacing: 1 },
  title: { fontSize: 19, fontFamily: Fonts.extrabold, color: Colors.ink, marginTop: 2 },
  text: { fontSize: 14.5, lineHeight: 21, fontFamily: Fonts.regular, color: '#45483D', marginTop: 6 },
  foot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 16 },
  skip: { fontSize: 14, fontFamily: Fonts.semibold, color: Colors.textSecondary },
  back: { paddingHorizontal: 10, paddingVertical: 10 },
  btn: {
    flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: Colors.primary,
    borderRadius: 999, paddingHorizontal: 18, minHeight: 44, ...ButtonShadow,
  },
  ghost: {
    flexDirection: 'row', alignItems: 'center', borderRadius: 999, paddingHorizontal: 18, minHeight: 44,
    borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.white,
  },
  btnText: { fontSize: 14.5, fontFamily: Fonts.bold, color: Colors.ink },
});
