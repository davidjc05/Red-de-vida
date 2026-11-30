import React, { useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity,
  StyleSheet, ActivityIndicator, KeyboardAvoidingView,
  Platform, ScrollView, ImageBackground, Image,
  Dimensions,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Colors, Fonts, CardShadow } from '../../constants/colors';
import { Building2, Cake, Eye, EyeOff, Globe, Lock, Mail, Phone, User } from 'lucide-react-native';
import { register, login, getRole, homeFor } from '../../services/api';
import { notify } from '../../services/ui';
import { maskBirth, parseBirth } from '../../services/dates';

const { width, height } = Dimensions.get('window');

// Estilo Limón: textos oscuros, botón amarillo y el formulario en una tarjeta blanca sobre la foto
const GREEN = Colors.ink;
const GREEN_LIGHT = '#FFFFFF';

function getPasswordStrength(pw: string): { level: 0 | 1 | 2 | 3 | 4; label: string; color: string } {
  if (pw.length === 0) return { level: 0, label: '', color: 'transparent' };
  if (pw.length < 6)   return { level: 1, label: 'Muy débil', color: '#EF4444' };
  if (pw.length < 8)   return { level: 2, label: 'Débil', color: '#E87B30' };
  const strong = /[A-Z]/.test(pw) && /[0-9]/.test(pw) && /[^A-Za-z0-9]/.test(pw);
  const medium = /[A-Z]/.test(pw) || /[0-9]/.test(pw);
  if (strong) return { level: 4, label: 'Fuerte', color: Colors.success };
  if (medium) return { level: 3, label: 'Aceptable', color: '#639922' };
  return { level: 2, label: 'Débil', color: '#E87B30' };
}

export default function RegisterScreen() {
  const router = useRouter();
  const [name, setName]         = useState('');
  const [email, setEmail]       = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [showPw, setShowPw]     = useState(false);
  const [showPw2, setShowPw2]   = useState(false);
  const [loading, setLoading]   = useState(false);
  const [phone, setPhone]       = useState('');
  const [country, setCountry]   = useState('');
  const [city, setCity]         = useState('');
  const [birth, setBirth]       = useState('');
  const [accepted, setAccepted] = useState(false);

  const strength = getPasswordStrength(password);
  const passwordsMatch   = password2.length > 0 && password === password2;
  const passwordsMismatch = password2.length > 0 && password !== password2;

  async function handleRegister() {
    if (!name.trim() || !email.trim() || !phone.trim() || !country.trim() || !city.trim() || !birth.trim() || !password || !password2) {
      notify('Error', 'Rellena todos los campos');
      return;
    }
    if (password !== password2) {
      notify('Error', 'Las contraseñas no coinciden');
      return;
    }
    if (password.length < 8) {
      notify('Error', 'La contraseña debe tener al menos 8 caracteres');
      return;
    }
    const birthIso = parseBirth(birth);
    if (birthIso === 'invalid' || birthIso === null) {
      notify('Fecha no válida', 'Escribe solo los números de tu fecha de nacimiento, por ejemplo 17051990');
      return;
    }
    if (!accepted) {
      notify('Política de privacidad', 'Debes aceptar la política de privacidad para crear tu cuenta.');
      return;
    }
    setLoading(true);
    try {
      const created = await register(name.trim(), email.trim(), password, {
        phone: phone.trim() || undefined,
        country: country.trim() || undefined,
        city: city.trim() || undefined,
        birth_date: birthIso,
        accept_terms: true,
      });

      // Primero hay que comprobar que el email es real (código enviado al correo)
      if (created?.email_verified === false) {
        router.replace({ pathname: '/auth/verify', params: { email: email.trim() } });
        return;
      }

      // Los clientes nuevos esperan a que el entrenador apruebe su cuenta
      if (created?.status === 'pending') {
        notify(
          'Cuenta creada',
          'Tu entrenador debe aprobar tu cuenta antes de que puedas entrar. Cuando lo haga podrás iniciar sesión con tu email y contraseña.',
        );
        router.replace('/auth/login');
        return;
      }

      await login(email.trim(), password);
      router.replace(homeFor(await getRole()));
    } catch (e: any) {
      notify('Error', e.message);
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

          {/* ── LOGO + VOLVER ── */}
          <View style={s.logoSection}>
            <TouchableOpacity onPress={() => router.back()} style={s.backBtn}>
              <Text style={s.backText}>← Volver</Text>
            </TouchableOpacity>
            <Image
              source={require('../../assets/images/logotipo.webp')}
              style={s.logo}
              resizeMode="contain"
            />
            <Text style={s.subtitle}>Empieza gratis hoy</Text>
          </View>

          {/* ── FORMULARIO ── */}
          <View style={s.formSection}>

            {/* NOMBRE */}
            <Text style={s.fieldLabel}>Nombre</Text>
            <View style={s.inputWrap}>
              <View style={s.inputIcon}><User size={18} color={Colors.accent} /></View>
              <TextInput
                style={s.input}
                placeholder="Tu nombre"
                placeholderTextColor="rgba(31,27,14,0.38)"
                autoCapitalize="words"
                value={name}
                onChangeText={setName}
              />
            </View>

            {/* EMAIL */}
            <Text style={s.fieldLabel}>Email</Text>
            <View style={s.inputWrap}>
              <View style={s.inputIcon}><Mail size={18} color={Colors.accent} /></View>
              <TextInput
                style={s.input}
                placeholder="tu@email.com"
                placeholderTextColor="rgba(31,27,14,0.38)"
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                value={email}
                onChangeText={setEmail}
              />
            </View>

            {/* TELÉFONO */}
            <Text style={s.fieldLabel}>Teléfono</Text>
            <View style={s.inputWrap}>
              <View style={s.inputIcon}><Phone size={18} color={Colors.accent} /></View>
              <TextInput
                style={s.input}
                placeholder="600 123 456"
                placeholderTextColor="rgba(31,27,14,0.38)"
                keyboardType="phone-pad"
                value={phone}
                onChangeText={setPhone}
              />
            </View>

            {/* PAÍS */}
            <Text style={s.fieldLabel}>País</Text>
            <View style={s.inputWrap}>
              <View style={s.inputIcon}><Globe size={18} color={Colors.accent} /></View>
              <TextInput
                style={s.input}
                placeholder="España"
                placeholderTextColor="rgba(31,27,14,0.38)"
                autoCapitalize="words"
                value={country}
                onChangeText={setCountry}
              />
            </View>

            {/* CIUDAD */}
            <Text style={s.fieldLabel}>Ciudad</Text>
            <View style={s.inputWrap}>
              <View style={s.inputIcon}><Building2 size={18} color={Colors.accent} /></View>
              <TextInput
                style={s.input}
                placeholder="Madrid"
                placeholderTextColor="rgba(31,27,14,0.38)"
                autoCapitalize="words"
                value={city}
                onChangeText={setCity}
              />
            </View>

            {/* FECHA DE NACIMIENTO */}
            <Text style={s.fieldLabel}>Fecha de nacimiento</Text>
            <View style={s.inputWrap}>
              <View style={s.inputIcon}><Cake size={18} color={Colors.accent} /></View>
              <TextInput
                style={s.input}
                placeholder="DD/MM/AAAA"
                placeholderTextColor="rgba(31,27,14,0.38)"
                keyboardType="number-pad"
                maxLength={10}
                value={birth}
                onChangeText={t => setBirth(prev => maskBirth(t, prev))}
              />
            </View>

            {/* CONTRASEÑA */}
            <Text style={s.fieldLabel}>Contraseña</Text>
            <View style={s.inputWrap}>
              <View style={s.inputIcon}><Lock size={18} color={Colors.accent} /></View>
              <TextInput
                style={[s.input, { flex: 1 }]}
                placeholder="Mínimo 8 caracteres"
                placeholderTextColor="rgba(31,27,14,0.38)"
                secureTextEntry={!showPw}
                value={password}
                onChangeText={setPassword}
              />
              <TouchableOpacity onPress={() => setShowPw(v => !v)} style={s.eyeBtn}>
                {showPw ? <EyeOff size={20} color={Colors.textSecondary} /> : <Eye size={20} color={Colors.textSecondary} />}
              </TouchableOpacity>
            </View>

            {/* Barra fortaleza */}
            {password.length > 0 && (
              <View style={s.strengthWrap}>
                <View style={s.strengthBars}>
                  {[1, 2, 3, 4].map(i => (
                    <View
                      key={i}
                      style={[
                        s.strengthBar,
                        { backgroundColor: i <= strength.level ? strength.color : Colors.primaryLight },
                      ]}
                    />
                  ))}
                </View>
                <Text style={[s.strengthLabel, { color: strength.color }]}>
                  {strength.label}
                </Text>
              </View>
            )}

            {/* REPETIR CONTRASEÑA */}
            <Text style={[s.fieldLabel, { marginTop: 14 }]}>Repetir contraseña</Text>
            <View style={[
              s.inputWrap,
              passwordsMismatch && { borderColor: '#EF4444' },
              passwordsMatch    && { borderColor: Colors.success },
            ]}>
              <View style={s.inputIcon}><Lock size={18} color={Colors.accent} /></View>
              <TextInput
                style={[s.input, { flex: 1 }]}
                placeholder="Repite tu contraseña"
                placeholderTextColor="rgba(31,27,14,0.38)"
                secureTextEntry={!showPw2}
                value={password2}
                onChangeText={setPassword2}
              />
              <TouchableOpacity onPress={() => setShowPw2(v => !v)} style={s.eyeBtn}>
                {showPw2 ? <EyeOff size={20} color={Colors.textSecondary} /> : <Eye size={20} color={Colors.textSecondary} />}
              </TouchableOpacity>
            </View>
            {passwordsMismatch && (
              <Text style={s.errorText}>Las contraseñas no coinciden</Text>
            )}
            {passwordsMatch && (
              <Text style={s.successText}>✓ Las contraseñas coinciden</Text>
            )}

            {/* POLÍTICA DE PRIVACIDAD */}
            <TouchableOpacity
              style={s.consentRow}
              onPress={() => setAccepted(v => !v)}
              activeOpacity={0.8}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: accepted }}
            >
              <View style={[s.checkbox, accepted && s.checkboxOn]}>
                {accepted && <Text style={s.checkMark}>✓</Text>}
              </View>
              <Text style={s.consentText}>
                He leído y acepto la{' '}
                <Text style={s.consentLink} onPress={() => router.push('/privacy')}>
                  política de privacidad
                </Text>
                , incluido el tratamiento de mis datos de entrenamiento y actividad.
              </Text>
            </TouchableOpacity>

            {/* BOTÓN */}
            <TouchableOpacity
              style={[s.btnPrimary, loading && { opacity: 0.6 }]}
              onPress={handleRegister}
              disabled={loading}
              activeOpacity={0.85}
            >
              {loading
                ? <ActivityIndicator color={Colors.ink} />
                : <Text style={s.btnText}>Crear cuenta</Text>
              }
            </TouchableOpacity>

            {/* LOGIN */}
            <View style={s.loginRow}>
              <Text style={s.loginHint}>¿Ya tienes cuenta? </Text>
              <TouchableOpacity onPress={() => router.push('/auth/login')}>
                <Text style={s.loginLink}>Inicia sesión</Text>
              </TouchableOpacity>
            </View>

          </View>

        </ScrollView>
      </KeyboardAvoidingView>
    </ImageBackground>
  );
}

const s = StyleSheet.create({
  bg: { flex: 1, width, height },
  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(255,247,209,0.30)',
  },
  kav: { flex: 1 },
  scroll: {
    flexGrow: 1,
    paddingBottom: 40,
  },

  // Logo
  logoSection: {
    alignItems: 'center',
    paddingTop: height * 0.06,
    paddingBottom: 16,
    paddingHorizontal: 28,
  },
  backBtn: {
    alignSelf: 'flex-start',
    marginBottom: 12,
  },
  backText: {
    fontSize: 15,
    color: GREEN,
    fontFamily: Fonts.semibold,
  },
  logo: {
    width: 110,
    height: 110,
  },
  subtitle: {
    fontSize: 13,
    color: GREEN,
    fontFamily: Fonts.semibold,
    marginTop: 6,
    opacity: 0.7,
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
    marginBottom: 14,
    minHeight: 54,
    shadowColor: '#785A00',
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

  // Fortaleza
  strengthWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: -6,
    marginBottom: 8,
  },
  strengthBars: {
    flexDirection: 'row',
    gap: 4,
    flex: 1,
  },
  strengthBar: {
    flex: 1,
    height: 4,
    borderRadius: 99,
  },
  strengthLabel: {
    fontSize: 11,
    fontFamily: Fonts.semibold,
    minWidth: 64,
    textAlign: 'right',
  },

  errorText: {
    fontSize: 12,
    color: '#EF4444',
    marginTop: -8,
    marginBottom: 8,
    marginLeft: 4,
  },
  successText: {
    fontSize: 12,
    color: Colors.success,
    fontFamily: Fonts.semibold,
    marginTop: -8,
    marginBottom: 8,
    marginLeft: 4,
  },

  // Botón
  btnPrimary: {
    backgroundColor: Colors.primary,
    borderRadius: 30,
    paddingVertical: 17,
    alignItems: 'center',
    marginTop: 12,
    marginBottom: 20,
    // borde inferior más oscuro: efecto botón "pulsable"
    borderBottomWidth: 4,
    borderBottomColor: Colors.primaryDark,
  },
  btnText: {
    color: Colors.ink,
    fontSize: 17,
    fontFamily: Fonts.extrabold,
    letterSpacing: 0.3,
  },

  // Login
  consentRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginTop: 14, marginBottom: 4 },
  checkbox: {
    width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: Colors.primaryDark,
    alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF', marginTop: 1,
  },
  checkboxOn: { backgroundColor: Colors.primary },
  checkMark: { color: Colors.ink, fontSize: 14, fontFamily: Fonts.extrabold,},
  consentText: { flex: 1, fontSize: 13, lineHeight: 19, color: '#1F1B0E' },
  consentLink: { color: GREEN, fontFamily: Fonts.bold, textDecorationLine: 'underline' },
  loginRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
  },
  loginHint: {
    fontSize: 14,
    color: Colors.textSecondary,
  },
  loginLink: {
    fontSize: 14,
    color: GREEN,
    fontFamily: Fonts.extrabold,
  },
});