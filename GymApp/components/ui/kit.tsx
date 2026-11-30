// Piezas comunes del diseño nuevo (estilo "web moderna"): tarjetas blancas que flotan,
// botones en forma de pastilla, anillo de progreso, gráfica de barras, etiquetas de estado…
// Todas las pantallas las usan para que la app se vea igual en todas partes.
import React from 'react';
import {
  ActivityIndicator, Image, ScrollView, StyleProp, StyleSheet, Text, TouchableOpacity,
  useWindowDimensions, View, ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import { ButtonShadow, CardShadow, Colors, Fonts, Radius, WIDE_BREAKPOINT } from '../../constants/colors';

// ¿Pantalla ancha (ordenador)? Se recalcula al cambiar el tamaño de la ventana.
export function useWide() {
  const { width } = useWindowDimensions();
  return width >= WIDE_BREAKPOINT;
}

export function initials(name?: string | null) {
  return String(name ?? '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]?.toUpperCase() ?? '').join('') || '?';
}

export function firstName(name?: string | null) {
  return String(name ?? '').trim().split(/\s+/)[0] ?? '';
}

export function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Buenos días' : h < 20 ? 'Buenas tardes' : 'Buenas noches';
}

// ── Pantalla con scroll; en el ordenador el contenido se centra con un ancho máximo ──
export function Screen({ children, maxWidth = 1180, padded = true, refresh }: {
  children: React.ReactNode; maxWidth?: number; padded?: boolean; refresh?: React.ReactElement<any>;
}) {
  const wide = useWide();
  return (
    <SafeAreaView style={k.screen} edges={['top']}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: 40 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={refresh}
      >
        <View style={[
          { width: '100%', maxWidth, alignSelf: 'center' },
          padded && { paddingHorizontal: wide ? 32 : 18, paddingTop: wide ? 28 : 10 },
        ]}>
          {children}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

// ── Cabecera de pantalla: título grande, subtítulo y algo a la derecha (botón, avatar…) ──
export function Header({ eyebrow, title, subtitle, right }: {
  eyebrow?: string; title: string; subtitle?: string; right?: React.ReactNode;
}) {
  return (
    <View style={k.header}>
      <View style={{ flex: 1, minWidth: 0 }}>
        {!!eyebrow && <Text style={k.eyebrow}>{eyebrow}</Text>}
        <Text style={k.title} numberOfLines={2}>{title}</Text>
        {!!subtitle && <Text style={k.subtitle}>{subtitle}</Text>}
      </View>
      {right}
    </View>
  );
}

// ── Tarjeta blanca con sombra suave ──
export function Card({ children, style, tint }: {
  children: React.ReactNode; style?: StyleProp<ViewStyle>; tint?: 'lime' | 'dashed';
}) {
  return (
    <View style={[
      k.card,
      tint === 'lime' && { backgroundColor: Colors.primaryMid },
      tint === 'dashed' && { borderWidth: 1.5, borderStyle: 'dashed', borderColor: Colors.primaryDark, shadowOpacity: 0, elevation: 0 },
      style,
    ]}>
      {children}
    </View>
  );
}

// ── Botón en forma de pastilla ──
export function PillButton({ label, onPress, icon, variant = 'primary', disabled, loading, style, small, accessibilityLabel }: {
  label: string; onPress?: () => void; icon?: React.ReactNode; variant?: 'primary' | 'ghost' | 'dark';
  disabled?: boolean; loading?: boolean; style?: StyleProp<ViewStyle>; small?: boolean; accessibilityLabel?: string;
}) {
  const bg = variant === 'primary' ? Colors.primary : variant === 'dark' ? Colors.ink : Colors.white;
  const fg = variant === 'dark' ? Colors.white : Colors.ink;
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled || loading}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      style={[
        k.pill,
        small && { minHeight: 42, paddingHorizontal: 16 },
        { backgroundColor: bg, opacity: disabled ? 0.5 : 1 },
        variant === 'primary' && ButtonShadow,
        variant === 'ghost' && { borderWidth: 1, borderColor: Colors.border },
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={fg} /> : (
        <>
          {icon}
          <Text style={[k.pillText, small && { fontSize: 14 }, { color: fg }]} numberOfLines={1}>{label}</Text>
        </>
      )}
    </TouchableOpacity>
  );
}

// ── Título de sección con enlace opcional a la derecha ──
export function SectionTitle({ title, icon, action, onAction }: {
  title: string; icon?: React.ReactNode; action?: string; onAction?: () => void;
}) {
  return (
    <View style={k.sectionRow}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
        {icon}
        <Text style={k.sectionTitle}>{title}</Text>
      </View>
      {!!action && (
        <TouchableOpacity onPress={onAction} accessibilityRole="button" hitSlop={8}>
          <Text style={k.sectionAction}>{action} ›</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

// ── Cuadro con un número grande ──
export function StatTile({ value, label, icon, highlight, style }: {
  value: string; label: string; icon?: React.ReactNode; highlight?: boolean; style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[k.tile, highlight && { backgroundColor: Colors.primary }, style]}>
      {icon}
      <Text style={k.tileValue} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      <Text style={k.tileLabel} numberOfLines={2}>{label}</Text>
    </View>
  );
}

// ── Etiqueta de estado ──
const TONES = {
  ok: { bg: Colors.successLight, fg: Colors.success },
  warn: { bg: Colors.warningLight, fg: Colors.warning },
  bad: { bg: Colors.errorLight, fg: Colors.error },
  muted: { bg: '#EFF0EA', fg: '#5F625A' },
  lime: { bg: Colors.primaryLight, fg: Colors.accent },
};
export type Tone = keyof typeof TONES;
export function Pill({ label, tone = 'muted' }: { label: string; tone?: Tone }) {
  const t = TONES[tone];
  return (
    <View style={[k.badge, { backgroundColor: t.bg }]}>
      <Text style={[k.badgeText, { color: t.fg }]} numberOfLines={1}>{label}</Text>
    </View>
  );
}

// ── Anillo de progreso (0–100) con lo que se quiera en el centro ──
export function ProgressRing({ pct, size = 104, stroke = 11, children }: {
  pct: number; size?: number; stroke?: number; children?: React.ReactNode;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(pct, 100));
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke="#EEF0E8" strokeWidth={stroke} fill="none" />
        {p > 0 && (
          <Circle
            cx={size / 2} cy={size / 2} r={r}
            stroke={Colors.primary} strokeWidth={stroke} fill="none" strokeLinecap="round"
            strokeDasharray={`${(c * p) / 100} ${c}`}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        )}
      </Svg>
      {children ?? (
        <Text style={{ fontSize: size * 0.24, fontFamily: Fonts.extrabold, color: Colors.ink }}>
          {Math.round(p)}<Text style={{ fontSize: size * 0.14, fontFamily: Fonts.bold }}>%</Text>
        </Text>
      )}
    </View>
  );
}

// ── Gráfica de barras redondeadas; la barra resaltada (hoy) va en lima fuerte ──
export function BarChart({ values, labels, highlight, height = 150 }: {
  values: number[]; labels: string[]; highlight?: number; height?: number;
}) {
  const max = Math.max(...values, 1);
  const top = niceMax(max);
  const grid = [top, Math.round(top / 2), 0];
  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      <View style={{ height, justifyContent: 'space-between' }}>
        {grid.map(g => <Text key={g} style={k.axis}>{g}</Text>)}
      </View>
      <View style={{ flex: 1 }}>
        <View style={{ height, flexDirection: 'row', alignItems: 'flex-end', gap: 6 }}>
          <View style={[StyleSheet.absoluteFill, { justifyContent: 'space-between' }]} pointerEvents="none">
            {grid.map(g => <View key={g} style={k.gridLine} />)}
          </View>
          {values.map((v, i) => (
            <View key={i} style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end', height: '100%' }}>
              <View
                accessibilityLabel={`${labels[i]}: ${v}`}
                style={{
                  width: '72%', maxWidth: 44, borderRadius: 10,
                  height: v > 0 ? Math.max((v / top) * height, 8) : 4,
                  backgroundColor: v === 0 ? '#ECEEE6' : i === highlight ? Colors.primary : '#EEF39A',
                }}
              />
            </View>
          ))}
        </View>
        <View style={{ flexDirection: 'row', gap: 6, marginTop: 8 }}>
          {labels.map((l, i) => (
            <Text key={i} style={[k.axis, { flex: 1, textAlign: 'center' }, i === highlight && { color: Colors.ink, fontFamily: Fonts.bold }]} numberOfLines={1}>{l}</Text>
          ))}
        </View>
      </View>
    </View>
  );
}
function niceMax(n: number) {
  if (n <= 4) return 4;
  if (n <= 10) return 10;
  const p = Math.pow(10, Math.floor(Math.log10(n)));
  return Math.ceil(n / (p / 2)) * (p / 2);
}

// ── Avatar con iniciales (opcionalmente con anillo lima) ──
export function Avatar({ name, size = 40, ring, uri }: { name?: string | null; size?: number; ring?: boolean; uri?: string | null }) {
  const inner = uri ? (
    <Image source={{ uri }} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: Colors.primaryLight }} accessibilityLabel={`Foto de ${name ?? ''}`} />
  ) : (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: Colors.primaryLight, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontFamily: Fonts.extrabold, color: Colors.ink, fontSize: size * 0.36 }}>{initials(name)}</Text>
    </View>
  );
  if (!ring) return inner;
  return (
    <View style={{ padding: 5, borderRadius: size, borderWidth: 4, borderColor: Colors.primary }}>{inner}</View>
  );
}

// ── Selector de pestañas pequeñas (Semanal / Mensual / Anual) ──
export function Segmented<T extends string>({ options, value, onChange }: {
  options: { key: T; label: string }[]; value: T; onChange: (v: T) => void;
}) {
  return (
    <View style={k.seg}>
      {options.map(o => {
        const on = o.key === value;
        return (
          <TouchableOpacity
            key={o.key}
            onPress={() => onChange(o.key)}
            style={[k.segItem, on && { backgroundColor: Colors.primary }]}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
          >
            <Text style={[k.segText, on && { color: Colors.ink, fontFamily: Fonts.bold }]}>{o.label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

// ── Icono dentro de un cuadradito redondeado ──
export function IconBox({ children, size = 44, tone = 'lime' }: { children: React.ReactNode; size?: number; tone?: 'lime' | 'white' | 'grey' }) {
  const bg = tone === 'lime' ? Colors.primaryLight : tone === 'white' ? Colors.white : '#F1F2EC';
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.32, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
      {children}
    </View>
  );
}

export const k = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 18 },
  eyebrow: { fontSize: 13, fontFamily: Fonts.semibold, color: Colors.textSecondary, marginBottom: 2 },
  title: { fontSize: 28, fontFamily: Fonts.extrabold, color: Colors.ink, letterSpacing: -0.6 },
  subtitle: { fontSize: 14, fontFamily: Fonts.regular, color: Colors.textSecondary, marginTop: 4 },
  card: { backgroundColor: Colors.surface, borderRadius: Radius.card, padding: 18, ...CardShadow },
  pill: {
    minHeight: 52, borderRadius: Radius.pill, paddingHorizontal: 22,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
  },
  pillText: { fontSize: 15.5, fontFamily: Fonts.bold },
  sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  sectionTitle: { fontSize: 16.5, fontFamily: Fonts.bold, color: Colors.ink },
  sectionAction: { fontSize: 13, fontFamily: Fonts.semibold, color: Colors.textSecondary },
  tile: { flex: 1, backgroundColor: Colors.surface, borderRadius: Radius.tile, padding: 14, gap: 4, minWidth: 0, ...CardShadow },
  tileValue: { fontSize: 24, fontFamily: Fonts.extrabold, color: Colors.ink, letterSpacing: -0.5 },
  tileLabel: { fontSize: 12, fontFamily: Fonts.regular, color: Colors.textSecondary },
  badge: { borderRadius: Radius.pill, paddingHorizontal: 10, paddingVertical: 4, alignSelf: 'flex-start' },
  badgeText: { fontSize: 11.5, fontFamily: Fonts.bold },
  axis: { fontSize: 10.5, fontFamily: Fonts.regular, color: '#9A9D94' },
  gridLine: { height: 1, backgroundColor: '#EFF0EA' },
  seg: { flexDirection: 'row', backgroundColor: '#EFF0EA', borderRadius: Radius.pill, padding: 4 },
  segItem: { flex: 1, borderRadius: Radius.pill, paddingVertical: 9, alignItems: 'center' },
  segText: { fontSize: 13.5, fontFamily: Fonts.semibold, color: Colors.textSecondary },
});
