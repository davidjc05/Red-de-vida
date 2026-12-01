import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  ActivityIndicator,
  Switch, Platform, TextInput, Modal, Image, Dimensions,
} from 'react-native';
import { useColorScheme } from '../../hooks/use-color-scheme';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import {
  Bell, Moon, Lock, Download, Info, Camera, LogOut, ChevronRight, ChevronLeft, Pencil,
} from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { Colors, CardShadow } from '../../constants/colors';
import {
  getMe, deleteToken, getMyWorkoutLogs, updateMe,
  changePassword, deleteMyAccount, uploadAvatar,
} from '../../services/api';
import { notify, confirmAction } from '../../services/ui';
import { MyForms } from '../../components/FormsPanel';
import { parseBirth, formatBirth, maskBirth } from '../../services/dates';

const { width } = Dimensions.get('window');

// Mismas fuentes que la pantalla de calendario
const FC  = 'PlusJakartaSans-ExtraBold';
const FB  = 'PlusJakartaSans-Regular';
const FBB = 'PlusJakartaSans-Bold';

// ─── Paleta ───────────────────────────────────────────────────────────────────
const P = {
  green:    '#3B6D11',
  greenMid: '#5A9E1A',
  greenLt:  '#EAF3DE',
  slate:    '#0F172A',
  slateCard:'#1E293B',
  border:   '#334155',
  textDim:  '#A3A69B',
  red:      '#C4242A',
  yellow:   '#F59E0B',
  blue:     '#3B82F6',
  purple:   '#8B5CF6',
};


// Paleta compartida con el calendario (misma ground, superficie y bordes)
const makePalette = (isDark: boolean) => ({
  bg:      isDark ? '#111111' : '#F8F9F4',
  surface: isDark ? '#1B1D17' : '#FFFFFF',
  text:    isDark ? '#F2F2F0' : '#1B1D17',
  textSub: isDark ? '#A1A1A0' : '#6B6E66',
  border:  isDark ? '#2A2A2A' : '#ECEEE4',
});

// "1.2t" -> { num: '1.2', unit: 't' } para pintar la unidad más pequeña y en gris
const splitUnit = (v: string) => {
  const m = String(v).match(/^(-?[\d.,]+)(.*)$/);
  return m ? { num: m[1], unit: m[2] } : { num: String(v), unit: '' };
};

// ─── Tarjeta de stat (etiqueta arriba, cifra debajo, sin icono) ───────────────
function StatCard({ icon, value, label, color, isDark }: {
  icon: string; value: string; label: string; color: string; isDark: boolean;
}) {
  const C = makePalette(isDark);
  const { num, unit } = splitUnit(value);
  return (
    <View style={sc.card}>
      <Text style={[sc.label, { color: C.textSub }]} numberOfLines={1}>{label}</Text>
      <Text style={[sc.value, { color: C.text }]}>
        {num}
        {unit ? <Text style={[sc.unit, { color: C.textSub }]}>{unit}</Text> : null}
      </Text>
    </View>
  );
}
const sc = StyleSheet.create({
  card:  { flex: 1, paddingVertical: 14, paddingHorizontal: 14, gap: 4 },
  label: { fontSize: 12, fontFamily: FB },
  value: { fontSize: 30, lineHeight: 32, fontFamily: FC, fontVariant: ['tabular-nums'] },
  unit:  { fontSize: 14, fontFamily: FBB },
});

// ─── Fila de ajuste ───────────────────────────────────────────────────────────
const SETTING_ICONS: Record<string, React.ComponentType<{ size?: number; color?: string }>> = {
  '🔔': Bell,
  '🌙': Moon,
  '🔒': Lock,
  '📊': Download,
  '❓': Info,
};

function SettingRow({ icon, label, sub, right, onPress, isDark, last }: {
  icon: string; label: string; sub?: string;
  right?: React.ReactNode; onPress?: () => void; isDark: boolean; last?: boolean;
}) {
  const C = makePalette(isDark);
  const Wrap: any = onPress ? TouchableOpacity : View;
  const Icon = SETTING_ICONS[icon] ?? Info;
  return (
    <Wrap
      style={[sr.row, { borderBottomColor: C.border, borderBottomWidth: last ? 0 : 1 }]}
      onPress={onPress}
      activeOpacity={0.7}
    >
      <Icon size={18} color={C.textSub} />
      <View style={{ flex: 1 }}>
        <Text style={[sr.label, { color: C.text }]}>{label}</Text>
        {sub ? <Text style={[sr.sub, { color: C.textSub }]}>{sub}</Text> : null}
      </View>
      {right ?? <ChevronRight size={18} color={C.textSub} />}
    </Wrap>
  );
}
const sr = StyleSheet.create({
  row:   { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 60, paddingVertical: 12 },
  label: { fontSize: 15, fontFamily: FBB },
  sub:   { fontSize: 12, fontFamily: FB, marginTop: 2 },
});

// ─── Piezas de formulario (fuera de la pantalla para que el teclado no se cierre al escribir) ───
type Pal = ReturnType<typeof makePalette>;

function InfoRow({ C, label, value, last }: { C: Pal; label: string; value?: string | null; last?: boolean }) {
  return (
    <View style={[s.infoRow, { borderBottomColor: C.border, borderBottomWidth: last ? 0 : 1 }]}>
      <Text style={[s.infoLabel, { color: C.textSub }]}>{label}</Text>
      <Text style={[s.infoValue, { color: value ? C.text : C.textSub }]} numberOfLines={2}>
        {value || 'Sin indicar'}
      </Text>
    </View>
  );
}

function FormField({
  C, label, value, onChange, placeholder, keyboardType, autoCapitalize, secure, maxLength,
}: {
  C: Pal; label: string; value: string; onChange: (v: string) => void;
  placeholder?: string; keyboardType?: any; autoCapitalize?: any; secure?: boolean; maxLength?: number;
}) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={[s.fieldLabel, { color: C.textSub }]}>{label}</Text>
      <TextInput
        style={[s.modalInput, { color: C.text, borderColor: C.border, backgroundColor: C.bg }]}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={C.textSub}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize}
        secureTextEntry={secure}
        maxLength={maxLength}
      />
    </View>
  );
}

// ─── Pantalla principal ───────────────────────────────────────────────────────
export default function ProfileScreen() {
  const isDark = useColorScheme() === 'dark';
  const router = useRouter();

  const C = makePalette(isDark);

  const [user, setUser] = useState<any>(null);
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [darkMode, setDarkMode] = useState(isDark);
  const [editModal, setEditModal] = useState(false);
  const [pwModal, setPwModal] = useState(false);
  const [pwCurrent, setPwCurrent] = useState('');
  const [pwNew, setPwNew] = useState('');
  const [pwNew2, setPwNew2] = useState('');
  const [pwSaving, setPwSaving] = useState(false);
  const [delModal, setDelModal] = useState(false);
  const [delPw, setDelPw] = useState('');
  const [delBusy, setDelBusy] = useState(false);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editCountry, setEditCountry] = useState('');
  const [editCity, setEditCity] = useState('');
  const [editBirth, setEditBirth] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const me = await getMe();
      setUser(me);
      setEditName(me?.name ?? '');
      try {
        const logsData = await getMyWorkoutLogs();
        setLogs(logsData ?? []);
      } catch { setLogs([]); }
    } catch {}
    finally { setLoading(false); }
  };

  // ── Stats globales ────────────────────────────────────────────────────────
  const totalSessions = new Set(logs.map((l: any) => l.assignment_id)).size;
  const totalKg = logs.reduce((s: number, l: any) => s + Number(l.kg ?? 0) * Number(l.reps ?? 1), 0);
  const maxKgEver = Math.max(...logs.map((l: any) => Number(l.kg ?? 0)), 0);

  // ── Foto ──────────────────────────────────────────────────────────────────
  // Se sube al servidor (que la recorta y la reduce), así se ve en cualquier dispositivo
  // y la entrenadora la ve en su lista de clientes.
  const pickPhoto = async () => {
    if (Platform.OS !== 'web') {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') { notify('Permiso necesario', 'Deja que la app vea tus fotos para elegir una.'); return; }
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true, aspect: [1, 1], quality: 0.6, base64: true,
    });
    if (result.canceled) return;
    const asset = result.assets[0];
    const image = asset.base64
      ? `data:${asset.mimeType ?? 'image/jpeg'};base64,${asset.base64}`
      : asset.uri; // en la web la foto ya llega como "data:..."
    if (!image?.startsWith('data:')) { notify('Foto', 'No se pudo leer la foto. Prueba con otra.'); return; }
    setPhotoBusy(true);
    try {
      const updated = await uploadAvatar(image);
      setUser(updated);
    } catch (e: any) {
      notify('No se pudo guardar la foto', e?.message ?? 'Inténtalo de nuevo');
    } finally { setPhotoBusy(false); }
  };

  const openEdit = () => {
    setEditName(user?.name ?? '');
    setEditPhone(user?.phone ?? '');
    setEditCountry(user?.country ?? '');
    setEditCity(user?.city ?? '');
    setEditBirth(formatBirth(user?.birth_date));
    setEditModal(true);
  };

  const saveProfile = async () => {
    if (!editName.trim()) { notify('Falta el nombre', 'El nombre no puede estar vacío'); return; }
    const birth = parseBirth(editBirth);
    if (birth === 'invalid') {
      notify('Fecha no válida', 'Escríbela como DD/MM/AAAA, por ejemplo 17/05/1990');
      return;
    }
    setSaving(true);
    try {
      const updated = await updateMe({
        name: editName.trim(),
        phone: editPhone.trim(),
        country: editCountry.trim(),
        city: editCity.trim(),
        birth_date: birth,
      });
      setUser(updated);
      setEditModal(false);
      notify('Perfil actualizado');
    } catch (e: any) {
      notify('Error', e?.message ?? 'No se pudo guardar');
    } finally { setSaving(false); }
  };

  const savePassword = async () => {
    if (pwNew.length < 8) { notify('Contraseña', 'La nueva contraseña debe tener al menos 8 caracteres.'); return; }
    if (pwNew !== pwNew2) { notify('Contraseña', 'Las contraseñas nuevas no coinciden.'); return; }
    setPwSaving(true);
    try {
      await changePassword(pwCurrent, pwNew);
      setPwModal(false);
      setPwCurrent(''); setPwNew(''); setPwNew2('');
      notify('Contraseña cambiada', 'Tu contraseña se ha actualizado.');
    } catch (e: any) {
      notify('Error', e?.message || 'No se pudo cambiar la contraseña');
    } finally {
      setPwSaving(false);
    }
  };

  // Recordatorios por correo: se guarda al momento; si falla, se deshace el cambio
  const handleToggleReminders = async (value: boolean) => {
    const before = user;
    setUser((u: any) => (u ? { ...u, email_reminders: value } : u));
    try {
      await updateMe({ email_reminders: value });
    } catch (e: any) {
      setUser(before);
      notify('Error', e?.message ?? 'No se pudo guardar el ajuste');
    }
  };

  const handleDeleteAccount = async () => {
    if (!delPw) { notify('Contraseña', 'Escribe tu contraseña para confirmar.'); return; }
    setDelBusy(true);
    try {
      await deleteMyAccount(delPw);
      await deleteToken();
      setDelModal(false);
      setDelPw('');
      notify('Cuenta eliminada', 'Tu cuenta y tus datos se han borrado.');
      router.replace('/auth/login');
    } catch (e: any) {
      notify('Error', e?.message ?? 'No se pudo borrar la cuenta');
    } finally {
      setDelBusy(false);
    }
  };

  const handleLogout = () => {
    confirmAction('Cerrar sesión', '¿Seguro que quieres salir?', 'Salir', async () => {
      await deleteToken();
      router.replace('/auth/login');
    }, true);
  };

  if (loading) {
    return (
      <SafeAreaView style={[s.container, { backgroundColor: C.bg }]} edges={['top']}>
        <View style={s.center}>
          <ActivityIndicator size="large" color={Colors.accent} />
        </View>
      </SafeAreaView>
    );
  }

  const initials = user?.name?.split(' ').map((w: string) => w[0]).join('').slice(0, 2).toUpperCase() ?? '?';
  const negative = isDark ? '#E5566F' : P.red;
  const isAdmin = user?.role === 'admin';



  return (
    <SafeAreaView style={[s.container, { backgroundColor: C.bg }]} edges={['top']}>

      {/* ── Modal cambiar contraseña ── */}
      <Modal visible={pwModal} transparent animationType="slide" onRequestClose={() => setPwModal(false)}>
        <View style={s.modalOverlay}>
          <View style={[s.modalCard, { backgroundColor: C.surface, borderColor: C.border }]}>
            <Text style={[s.modalTitle, { color: C.text }]}>Cambiar contraseña</Text>
            <FormField C={C} label="Contraseña actual" value={pwCurrent} onChange={setPwCurrent} secure autoCapitalize="none" />
            <FormField C={C} label="Nueva contraseña (mín. 8)" value={pwNew} onChange={setPwNew} secure autoCapitalize="none" />
            <FormField C={C} label="Repite la nueva contraseña" value={pwNew2} onChange={setPwNew2} secure autoCapitalize="none" />
            <View style={s.modalBtns}>
              <TouchableOpacity style={[s.modalBtnCancel, { borderColor: C.border }]} onPress={() => setPwModal(false)} disabled={pwSaving}>
                <Text style={{ color: C.textSub, fontFamily: FBB, fontSize: 15 }}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[s.modalBtnOk, { backgroundColor: Colors.primary, opacity: pwSaving ? 0.6 : 1 }]}
                onPress={savePassword}
                disabled={pwSaving}
              >
                {pwSaving
                  ? <ActivityIndicator color={Colors.ink} />
                  : <Text style={{ color: Colors.ink, fontFamily: FBB, fontSize: 15 }}>Cambiar</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* ── Modal eliminar cuenta ── */}
      <Modal visible={delModal} transparent animationType="slide" onRequestClose={() => setDelModal(false)}>
        <View style={s.modalOverlay}>
          <View style={[s.modalCard, { backgroundColor: C.surface, borderColor: C.border }]}>
            <Text style={[s.modalTitle, { color: negative }]}>Eliminar mi cuenta</Text>
            <Text style={{ color: C.textSub, fontSize: 14, lineHeight: 20 }}>
              Se borrarán para siempre tu perfil, tus rutinas asignadas, tus registros y tu actividad. Esta acción no se puede deshacer.
            </Text>
            <FormField C={C} label="Escribe tu contraseña para confirmar" value={delPw} onChange={setDelPw} secure autoCapitalize="none" />
            <View style={s.modalBtns}>
              <TouchableOpacity style={[s.modalBtnCancel, { borderColor: C.border }]} onPress={() => { setDelModal(false); setDelPw(''); }} disabled={delBusy}>
                <Text style={{ color: C.textSub, fontFamily: FBB, fontSize: 15 }}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[s.modalBtnOk, { backgroundColor: negative, opacity: delBusy ? 0.6 : 1 }]}
                onPress={handleDeleteAccount}
                disabled={delBusy}
              >
                {delBusy
                  ? <ActivityIndicator color="#fff" />
                  : <Text style={{ color: '#fff', fontFamily: FBB, fontSize: 15 }}>Eliminar</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* ── Modal editar perfil ── */}
      <Modal visible={editModal} transparent animationType="slide">
        <View style={s.modalOverlay}>
          <View style={[s.modalCard, { backgroundColor: C.surface, borderColor: C.border, maxHeight: '88%' }]}>
            <Text style={[s.modalTitle, { color: C.text }]}>Editar perfil</Text>
            <ScrollView contentContainerStyle={{ gap: 12 }} keyboardShouldPersistTaps="handled">
              <FormField C={C} label="Nombre" value={editName} onChange={setEditName} placeholder="Tu nombre" autoCapitalize="words" />
              <FormField C={C} label="Teléfono" value={editPhone} onChange={setEditPhone} placeholder="600 123 456" keyboardType="phone-pad" />
              <FormField C={C} label="País" value={editCountry} onChange={setEditCountry} placeholder="España" autoCapitalize="words" />
              <FormField C={C} label="Ciudad" value={editCity} onChange={setEditCity} placeholder="Madrid" autoCapitalize="words" />
              <FormField C={C} label="Fecha de nacimiento" value={editBirth} onChange={t => setEditBirth(prev => maskBirth(t, prev))} placeholder="DD/MM/AAAA" keyboardType="number-pad" maxLength={10} />
            </ScrollView>
            <View style={s.modalBtns}>
              <TouchableOpacity style={[s.modalBtnCancel, { borderColor: C.border }]} onPress={() => setEditModal(false)} disabled={saving}>
                <Text style={{ color: C.textSub, fontFamily: FBB, fontSize: 15 }}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[s.modalBtnOk, { backgroundColor: Colors.primary, opacity: saving ? 0.6 : 1 }]}
                onPress={saveProfile}
                disabled={saving}
              >
                {saving
                  ? <ActivityIndicator color={Colors.ink} />
                  : <Text style={{ color: Colors.ink, fontFamily: FBB, fontSize: 15 }}>Guardar</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>


      <ScrollView contentContainerStyle={{ paddingBottom: 60, width: '100%', maxWidth: 760, alignSelf: 'center' }} showsVerticalScrollIndicator={false}>

        {/* ════════════════════════════
            TÍTULO + IDENTIDAD
        ════════════════════════════ */}
        {/* Ya no es pestaña: se llega desde tu foto, así que lleva botón para volver */}
        <View style={[s.titleRow, { flexDirection: 'row', alignItems: 'center', gap: 12 }]}>
          <TouchableOpacity
            onPress={() => router.navigate(isAdmin ? '/(tabs)/clients' : '/(tabs)/inicio')}
            style={[s.backBtn, { backgroundColor: C.surface }]}
            accessibilityRole="button"
            accessibilityLabel="Volver"
          >
            <ChevronLeft size={20} color={C.text} />
          </TouchableOpacity>
          <Text style={[s.pageTitle, { color: C.text, fontSize: 26 }]}>Mis datos y ajustes</Text>
        </View>

        <View style={s.hero}>
          <TouchableOpacity
            style={s.avatarWrap}
            onPress={pickPhoto}
            activeOpacity={0.85}
            accessibilityLabel="Cambiar foto de perfil"
          >
            {photoBusy ? (
              <View style={[s.avatarPlaceholder, { backgroundColor: Colors.primaryLight }]}><ActivityIndicator color={Colors.ink} /></View>
            ) : user?.avatar ? (
              <Image source={{ uri: user.avatar }} style={s.avatarImg} />
            ) : (
              <View style={[
                s.avatarPlaceholder,
                { backgroundColor: isDark ? Colors.primary + '33' : Colors.primaryMid },
              ]}>
                <Text style={[s.avatarInitials, { color: isDark ? C.text : Colors.ink }]}>{initials}</Text>
              </View>
            )}
            <View style={[s.avatarEditBadge, { backgroundColor: C.surface, borderColor: C.border }]}>
              <Camera size={12} color={C.textSub} />
            </View>
          </TouchableOpacity>

          <View style={s.heroInfo}>
            <TouchableOpacity
              onPress={openEdit}
              style={s.nameRow}
              accessibilityLabel="Editar perfil"
            >
              <Text style={[s.heroName, { color: C.text }]} numberOfLines={1}>{user?.name ?? 'Usuario'}</Text>
              <Pencil size={14} color={C.textSub} />
            </TouchableOpacity>
            <Text style={[s.heroEmail, { color: C.textSub }]} numberOfLines={1}>{user?.email ?? ''}</Text>
            <View style={[
              s.roleBadge,
              { backgroundColor: isAdmin ? '#FEF3C7' : isDark ? '#2A2A2A' : '#ECEEE4' },
            ]}>
              <Text style={[
                s.roleText,
                { color: isAdmin ? '#92400E' : isDark ? '#D6D6D4' : '#4A4944' },
              ]}>
                {isAdmin ? 'Entrenador' : 'Atleta'}
              </Text>
            </View>
          </View>
        </View>

        {/* ════════════════════════════
            DATOS PERSONALES
        ════════════════════════════ */}
        <View style={[s.section, { paddingHorizontal: 16, marginTop: 20 }]}>
          <View style={s.sectionHeader}>
            <Text style={[s.sectionTitle, { color: C.text }]}>Mis datos</Text>
            <TouchableOpacity onPress={openEdit} accessibilityLabel="Editar mis datos">
              <Text style={{ color: Colors.accent, fontFamily: FBB, fontSize: 14 }}>Editar</Text>
            </TouchableOpacity>
          </View>
          <View style={[s.settingsCard, { backgroundColor: C.surface, borderColor: C.border }]}>
            <InfoRow C={C} label="Correo" value={user?.email} />
            <InfoRow C={C} label="Teléfono" value={user?.phone} />
            <InfoRow C={C} label="País" value={user?.country} />
            <InfoRow C={C} label="Ciudad" value={user?.city} />
            <InfoRow
              C={C}
              label="Fecha de nacimiento"
              value={user?.birth_date ? formatBirth(user.birth_date) : null}
              last
            />
          </View>
        </View>

        {/* ════════════════════════════
            FORMULARIOS (Google Forms)
        ════════════════════════════ */}
        {/* Los formularios de la entrenadora están ahora en la pantalla Clientes */}
        {!isAdmin && (
          <View style={{ paddingHorizontal: 16, marginTop: 20 }}>
            <MyForms C={C} />
          </View>
        )}

        {/* ════════════════════════════
            RESUMEN
        ════════════════════════════ */}
        {!isAdmin && (
        <View style={[s.section, { paddingHorizontal: 16, marginTop: 20 }]}>
          <Text style={[s.sectionTitle, { color: C.text }]}>Resumen</Text>
          <View style={[s.statsRow, { backgroundColor: C.surface, borderColor: C.border }]}>
            <StatCard icon="" value={String(totalSessions)} label="Sesiones" color={Colors.accent} isDark={isDark} />
            <View style={[s.statsDivider, { backgroundColor: C.border }]} />
            <StatCard icon="" value={`${(totalKg / 1000).toFixed(1)}t`} label="Volumen total" color={Colors.accent} isDark={isDark} />
            <View style={[s.statsDivider, { backgroundColor: C.border }]} />
            <StatCard icon="" value={`${maxKgEver}kg`} label="Mejor marca" color={Colors.accent} isDark={isDark} />
          </View>
        </View>
        )}


        {/* ════════════════════════════
            AJUSTES
        ════════════════════════════ */}
        <View style={[s.section, { paddingHorizontal: 16 }]}>
          <Text style={[s.sectionTitle, { color: C.text }]}>Ajustes</Text>
          <View style={[s.settingsCard, { backgroundColor: C.surface, borderColor: C.border }]}>
            <SettingRow
              icon="🔔"
              label="Recordatorios por correo"
              sub={isAdmin ? 'Rutina de hoy y clientes que llevan días sin entrenar' : 'Te avisamos por la mañana si tienes rutina ese día'}
              right={
                <Switch
                  value={user?.email_reminders !== false}
                  onValueChange={handleToggleReminders}
                  trackColor={{ false: C.border, true: Colors.primary }}
                  ios_backgroundColor={C.border}
                  thumbColor="#FFFFFF"
                />
              }
              isDark={isDark}
            />
            <SettingRow
              icon="🔒"
              label="Política de privacidad"
              onPress={() => router.push('/privacy')}
              isDark={isDark}
            />
            <SettingRow
              icon="❓"
              label="Ayuda y soporte"
              onPress={() => notify('Soporte', 'Contacta con tu entrenador para cualquier duda')}
              isDark={isDark}
              last
            />
          </View>
        </View>

        {/* ── Cambiar contraseña ── */}
        <View style={{ paddingHorizontal: 16, marginTop: 20 }}>
          <TouchableOpacity
            style={[s.logoutBtn, { borderColor: C.border }]}
            onPress={() => setPwModal(true)}
          >
            <Text style={[s.logoutText, { color: C.text }]}>Cambiar contraseña</Text>
          </TouchableOpacity>
        </View>

        {/* ── Cerrar sesión (acción destructiva, al final y aparte) ── */}
        <View style={{ paddingHorizontal: 16, marginTop: 12 }}>
          <TouchableOpacity
            style={[s.logoutBtn, { borderColor: negative }]}
            onPress={handleLogout}
          >
            <LogOut size={18} color={negative} />
            <Text style={[s.logoutText, { color: negative }]}>Cerrar sesión</Text>
          </TouchableOpacity>
        </View>

        {/* ── Eliminar cuenta (solo clientes) ── */}
        {!isAdmin && (
          <View style={{ paddingHorizontal: 16, marginTop: 12 }}>
            <TouchableOpacity style={{ paddingVertical: 12, alignItems: 'center' }} onPress={() => setDelModal(true)}>
              <Text style={{ color: negative, fontSize: 14, textDecorationLine: 'underline' }}>Eliminar mi cuenta</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* ── Versión ── */}
        <Text style={[s.version, { color: C.textSub }]}>Red de Vida v1.0.0</Text>

      </ScrollView>
    </SafeAreaView>
  );
}

// ─── Estilos ──────────────────────────────────────────────────────────────────
// Radios: tarjetas 14, controles 12, chips y pills 99. Sin sombras ni degradados.
const s = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },

  // Título + identidad
  titleRow: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 },
  backBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', ...CardShadow },
  pageTitle: { fontSize: 30, lineHeight: 32, fontFamily: FC },

  // Cabecera centrada: foto con anillo lima, nombre y etiqueta
  hero: { alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingBottom: 4 },
  avatarWrap: { position: 'relative', padding: 5, borderRadius: 60, borderWidth: 4, borderColor: Colors.primary },
  avatarPlaceholder: {
    width: 88, height: 88, borderRadius: 44,
    alignItems: 'center', justifyContent: 'center',
  },
  avatarImg: { width: 88, height: 88, borderRadius: 44 },
  avatarInitials: { fontSize: 28, fontFamily: FC },
  avatarEditBadge: {
    position: 'absolute', bottom: -2, right: -2,
    width: 26, height: 26, borderRadius: 13,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1,
  },
  heroInfo: { gap: 4, alignItems: 'center', alignSelf: 'stretch' },
  nameRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 32 },
  heroName: { fontSize: 22, fontFamily: FBB, flexShrink: 1 },
  heroEmail: { fontSize: 13, fontFamily: FB, textAlign: 'center' },
  roleBadge: { paddingHorizontal: 10, height: 22, borderRadius: 99, justifyContent: 'center', marginTop: 2 },
  roleText: { fontSize: 12, fontFamily: FBB },

  // Secciones
  section: { gap: 12, marginBottom: 8, marginTop: 16 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionTitle: { fontSize: 17, fontFamily: FBB },
  sectionSub: { fontSize: 12, fontFamily: FB },

  // KPIs: un solo contenedor dividido por líneas
  statsRow: { flexDirection: 'row', borderRadius: 22, borderWidth: 0, ...CardShadow },
  statsDivider: { width: 1, alignSelf: 'stretch', marginVertical: 14 },

  // Progreso
  progressCard: { borderRadius: 14, borderWidth: 1, padding: 16, gap: 16 },
  exSelector: { gap: 8, paddingBottom: 2 },
  exChip: {
    height: 34, justifyContent: 'center',
    paddingHorizontal: 14, borderRadius: 99, borderWidth: 1,
  },
  exChipText: { fontSize: 13, fontFamily: FBB, maxWidth: 140 },
  exStatRow: { flexDirection: 'row' },
  exStatItem: { flex: 1, gap: 2 },
  exStatVal: { fontSize: 28, lineHeight: 30, fontFamily: FC, fontVariant: ['tabular-nums'] },
  exStatUnit: { fontSize: 14, fontFamily: FBB },
  exStatLbl: { fontSize: 12, fontFamily: FB },

  // Tabla de máximos
  maxTable: { borderTopWidth: 1, paddingTop: 14 },
  maxTableTitle: { fontSize: 12, fontFamily: FBB, marginBottom: 4 },
  maxRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  maxName: { flex: 1, fontSize: 14, fontFamily: FBB },
  maxKg: { fontSize: 16, fontFamily: FBB, fontVariant: ['tabular-nums'], textAlign: 'right' },
  maxKgUnit: { fontSize: 12, fontFamily: FB },

  // Datos y clientes
  fieldLabel: { fontSize: 12, fontFamily: FBB },
  infoRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16, minHeight: 46, paddingVertical: 8 },
  infoLabel: { fontSize: 13, fontFamily: FB },
  infoValue: { fontSize: 14, fontFamily: FBB, flexShrink: 1, textAlign: 'right' },
  clientRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56, paddingVertical: 8 },
  clientName: { fontSize: 15, fontFamily: FBB },
  clientEmail: { fontSize: 12, fontFamily: FB },
  statusPill: { paddingHorizontal: 10, height: 22, borderRadius: 99, justifyContent: 'center' },
  statusPillText: { fontSize: 12, fontFamily: FBB },

  // Ajustes
  settingsCard: { borderRadius: 22, borderWidth: 0, paddingHorizontal: 18, ...CardShadow },

  // Estado vacío: conserva el marco con un borde discontinuo
  emptyCard: {
    borderRadius: 14, borderWidth: 1, borderStyle: 'dashed',
    paddingVertical: 28, paddingHorizontal: 24, alignItems: 'center', gap: 6,
  },
  emptyTitle: { fontSize: 16, fontFamily: FBB },
  emptySub: { fontSize: 13, fontFamily: FB, textAlign: 'center', lineHeight: 18 },

  // Cerrar sesión
  logoutBtn: {
    borderRadius: 12, borderWidth: 1, minHeight: 48,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
  },
  logoutText: { fontSize: 15, fontFamily: FBB },

  version: { fontSize: 12, fontFamily: FB, textAlign: 'center', marginTop: 16 },

  // Modal
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', paddingHorizontal: 24 },
  modalCard: { borderRadius: 14, borderWidth: 1, padding: 20, gap: 16 },
  modalTitle: { fontSize: 22, lineHeight: 24, fontFamily: FC },
  modalInput: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, minHeight: 48, fontSize: 16, fontFamily: FB },
  modalBtns: { flexDirection: 'row', gap: 10 },
  modalBtnCancel: { flex: 1, borderWidth: 1, borderRadius: 12, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  modalBtnOk: { flex: 1, borderRadius: 12, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
});