import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  ImageBackground,
  Image,
  Dimensions,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Colors, Fonts, CardShadow, ButtonShadow } from '../../constants/colors';
import { CircleAlert, CircleCheck, Eye, EyeOff, Lock, Mail } from 'lucide-react-native';
import { login, getRole, homeFor } from '../../services/api';
import { notify } from '../../services/ui';

const { width, height } = Dimensions.get('window');

// Avisos sobre el estado de la cuenta, en la propia pantalla (no en una ventanita del navegador)
type Aviso = { title: string; text: string; ok?: boolean };
const AVISOS: Record<string, Aviso> = {
  creada: {
    title: '¡Cuenta creada!',
    text: 'Ahora tu entrenadora tiene que aprobarla. Te llegará un correo cuando ya puedas entrar con tu email y tu contraseña.',
    ok: true,
  },
  pendiente: {
    title: 'Tu cuenta está pendiente',
    text: 'Tu entrenadora todavía tiene que aprobarla. Te llegará un correo cuando ya puedas entrar.',
  },
  caducada: {
    title: 'Tu suscripción ha terminado',
    text: 'Habla con tu entrenadora para renovarla. En cuanto lo haga, podrás volver a entrar con tu email y tu contraseña.',
  },
  pausada: {
    title: 'Tu cuenta está en pausa',
    text: 'Tu entrenadora ha pausado tu suscripción. Habla con ella para volver a activarla.',
  },
  inactiva: {
    title: 'Tu cuenta no está activa ahora mismo',
    text: 'Habla con tu entrenadora para activarla. Después podrás entrar con tu email y tu contraseña.',
  },
};

// Pasa el mensaje del servidor al aviso que le corresponde (o nada si es otro error)
function avisoFromError(msg: string): string | null {
  const m = msg.toLowerCase();
  if (m.includes('pendiente')) return 'pendiente';
  if (m.includes('caducad')) return 'caducada';
  if (m.includes('cancelada')) return 'pausada';
  return null;
}

export default function LoginScreen() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const params = useLocalSearchParams<{ aviso?: string }>();
  const [avisoKey, setAvisoKey] = useState<string | null>(typeof params.aviso === 'string' ? params.aviso : null);
  const aviso = avisoKey ? AVISOS[avisoKey] : undefined;

  async function handleLogin() {
    if (!email || !password) {
      notify('Error', 'Rellena todos los campos');
      return;
    }
    setLoading(true);
    try {
      await login(email.trim(), password);
      const role = await getRole();
      router.replace(homeFor(role));
    } catch (e: any) {
      if (e?.message === 'EMAIL_NO_VERIFICADO') {
        notify('Verifica tu email', 'Te hemos enviado un código a tu correo. Introdúcelo para continuar.');
        router.push({ pathname: '/auth/verify', params: { email: email.trim() } });
      } else {
        const key = avisoFromError(e?.message || '');
        if (key) setAvisoKey(key);
        else notify('Error de acceso', e?.message || 'Error desconocido');
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <ImageBackground
      source={require('../../assets/images/fondoLoginyRegistro.webp')}
      style={s.bg}
      resizeMode="cover"
    >
      {/* Overlay suave para dar legibilidad */}
      <View style={s.overlay} />

      <KeyboardAvoidingView
        style={s.kav}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          contentContainerStyle={s.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >

          {/* ── LOGO ── */}
          <View style={s.logoSection}>
            <Image
              source={require('../../assets/images/logotipo.webp')}
              style={s.logo}
              resizeMode="contain"
            />
          </View>

          {/* ── FORMULARIO ── */}
          <View style={s.formSection}>

            {aviso && (
              <View style={[s.aviso, aviso.ok && s.avisoOk]} accessibilityRole="alert">
                {aviso.ok
                  ? <CircleCheck size={20} color="#166534" />
                  : <CircleAlert size={20} color="#92400E" />}
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={[s.avisoTitle, aviso.ok && { color: '#166534' }]}>{aviso.title}</Text>
                  <Text style={[s.avisoText, aviso.ok && { color: '#14532D' }]}>{aviso.text}</Text>
                </View>
              </View>
            )}

            {/* EMAIL */}
            <Text style={s.fieldLabel}>Email</Text>
            <View style={s.inputWrap}>
              <View style={s.inputIcon}><Mail size={18} color={Colors.accent} /></View>
              <TextInput
                style={s.input}
                placeholder="tu@email.com"
                placeholderTextColor="rgba(27,29,23,0.38)"
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                value={email}
                onChangeText={setEmail}
              />
            </View>

            {/* CONTRASEÑA */}
            <Text style={s.fieldLabel}>Contraseña</Text>
            <View style={s.inputWrap}>
              <View style={s.inputIcon}><Lock size={18} color={Colors.accent} /></View>
              <TextInput
                style={[s.input, { flex: 1 }]}
                placeholder="••••••••"
                placeholderTextColor="rgba(27,29,23,0.38)"
                secureTextEntry={!showPassword}
                value={password}
                onChangeText={setPassword}
              />
              <TouchableOpacity
                onPress={() => setShowPassword(v => !v)}
                style={s.eyeBtn}
              >
                {showPassword ? <EyeOff size={20} color={Colors.textSecondary} /> : <Eye size={20} color={Colors.textSecondary} />}
              </TouchableOpacity>
            </View>

            {/* BOTÓN INICIAR */}
            <TouchableOpacity
              style={[s.btnPrimary, loading && { opacity: 0.6 }]}
              onPress={handleLogin}
              disabled={loading}
              activeOpacity={0.85}
            >
              {loading
                ? <ActivityIndicator color={Colors.ink} />
                : <Text style={s.btnText}>Iniciar sesión</Text>
              }
            </TouchableOpacity>

            {/* OLVIDÉ */}
            <TouchableOpacity style={s.forgotWrap} onPress={() => router.push('/auth/forgot')}>
              <Text style={s.forgot}>¿Olvidaste tu contraseña?</Text>
            </TouchableOpacity>

            {/* REGISTRO */}
            <View style={s.registerRow}>
              <Text style={s.registerHint}>¿Sin cuenta? </Text>
              <TouchableOpacity onPress={() => router.push('/auth/register')}>
                <Text style={s.registerLink}>Regístrate</Text>
              </TouchableOpacity>
            </View>

          </View>

        </ScrollView>
      </KeyboardAvoidingView>
    </ImageBackground>
  );
}

// Estilo Lima: textos oscuros, botón lima y el formulario en una tarjeta blanca sobre la foto
const GREEN = Colors.ink;
const GREEN_LIGHT = '#FFFFFF';

const s = StyleSheet.create({
  aviso: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 10,
    backgroundColor: '#FEF3C7', borderRadius: 16, padding: 14, marginBottom: 18,
  },
  avisoOk: { backgroundColor: '#DCFCE7' },
  avisoTitle: { fontSize: 15, fontFamily: Fonts.bold, color: '#92400E' },
  avisoText: { fontSize: 13.5, lineHeight: 19, fontFamily: Fonts.regular, color: '#78350F' },
  bg: { flex: 1, width, height },
  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(248,249,244,0.25)',
  },
  kav: { flex: 1 },
  scroll: {
    flexGrow: 1,
    justifyContent: 'space-between',
    paddingBottom: 40,
  },

  // Logo
  logoSection: {
    alignItems: 'center',
    paddingTop: height * 0.1,
    paddingBottom: 24,
  },
  logo: {
    width: 140,
    height: 140,
  },

  // Form
  formSection: {
    marginHorizontal: 18,
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 18,
    backgroundColor: 'rgba(255,255,255,0.94)',
    borderRadius: 26,
    ...CardShadow,
    gap: 0,
  },
  fieldLabel: {
    fontSize: 14,
    fontFamily: Fonts.bold,
    color: GREEN,
    marginBottom: 8,
    marginTop: 4,
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: GREEN_LIGHT,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 14,
    marginBottom: 16,
    minHeight: 54,
    // Glassmorphism suave
    shadowColor: '#2E3320',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 1,
  },
  inputIcon: {
    fontSize: 16,
    marginRight: 10,
  },
  input: {
    flex: 1,
    fontSize: 15,
    color: GREEN,
    fontFamily: Fonts.semibold,
    paddingVertical: 0,
  },
  eyeBtn: { padding: 4 },
  eyeIcon: { fontSize: 16 },

  // Botón
  btnPrimary: {
    backgroundColor: Colors.primary,
    borderRadius: 999,
    paddingVertical: 17,
    alignItems: 'center',
    marginTop: 8,
    marginBottom: 20,
    ...ButtonShadow,
  },
  btnText: {
    color: Colors.ink,
    fontSize: 17,
    fontFamily: Fonts.extrabold,
    letterSpacing: 0.3,
  },

  // Olvidé
  forgotWrap: {
    alignItems: 'center',
    marginBottom: 24,
  },
  forgot: {
    fontSize: 13,
    color: Colors.accent,
    fontFamily: Fonts.semibold,
  },

  // Registro
  registerRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
  },
  registerHint: {
    fontSize: 14,
    color: Colors.textSecondary,
  },
  registerLink: {
    fontSize: 14,
    color: GREEN,
    fontFamily: Fonts.extrabold,
  },
});