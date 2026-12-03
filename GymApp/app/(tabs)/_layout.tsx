import { Tabs, Redirect, useRouter } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/tabs';
import React, { useCallback, useEffect, useState } from 'react';
import { PlatformPressable } from 'expo-router/react-navigation';
import { Image, Platform, Text, TouchableOpacity, View } from 'react-native';
import { Colors, Fonts } from '../../constants/colors';
import { getChatUnread, getMe, getToken, setOnUnauthorized } from '../../services/api';
import { Avatar, useWide } from '../../components/ui/kit';
import { onChatChanged, usePolling } from '../../components/ChatThread';
import { ProfileButton } from '../../components/ProfileMenu';
import { TutorialOverlay, TutorialTarget } from '../../components/Tutorial';

import {
  House,
  CalendarDays,
  Dumbbell,
  Repeat,
  Activity,
  User,
  Users,
  LibraryBig,
  MessageCircle,
  ChevronUp,
} from 'lucide-react-native';

type IconT = React.ComponentType<{ size?: number; color?: string }>;

// Todas las pestañas, en el orden en que se ven
const TABS: { name: string; title: string; Icon: IconT }[] = [
  { name: 'clients', title: 'Clientes', Icon: Users },
  { name: 'inicio', title: 'Inicio', Icon: House },
  { name: 'calendar', title: 'Calendario', Icon: CalendarDays },
  { name: 'library', title: 'Librería', Icon: LibraryBig },
  { name: 'routines', title: 'Rutinas', Icon: Repeat },
  { name: 'exercises', title: 'Ejercicios', Icon: Dumbbell },
  { name: 'activity', title: 'Actividad', Icon: Activity },
  { name: 'chat', title: 'Chat', Icon: MessageCircle },
  { name: 'profile', title: 'Perfil', Icon: User },
];

// Qué pestañas se ven según quién entra. "Perfil" ya no es pestaña: se abre tocando tu foto
// (arriba en Inicio / Clientes, o abajo en el menú lateral del ordenador).
// Rutinas y Ejercicios están juntas en "Librería"
// (sus pantallas siguen existiendo, pero se abren desde allí).
// Actividad: la entrenadora la tiene siempre como pestaña (ve las carreras y paseos de sus clientes).
// Los clientes la abren desde Inicio, y solo en el móvil (en la web no tiene sentido sin GPS).
function visibleTabs(isAdmin: boolean) {
  return isAdmin
    ? ['clients', 'calendar', 'library', 'activity', 'chat']
    : ['inicio', 'calendar', 'library', 'chat'];
}

// Sin botón en la barra, pero se pueden abrir desde un acceso directo
const OPEN_FROM_SHORTCUT = ['profile', 'activity'];

// Icono de pestaña: la activa lleva una pastilla lima detrás
function TabIcon({ Icon, color, focused }: { Icon: IconT; color: string; focused: boolean }) {
  return (
    <View style={{
      backgroundColor: focused ? Colors.primary : 'transparent',
      borderRadius: 14, paddingHorizontal: 16, paddingVertical: 4,
    }}>
      <Icon size={20} color={color} />
    </View>
  );
}

// Menú lateral para el ordenador (en vez de la barra de abajo)
function Sidebar({ state, emitter, navigateToTab, names, user, badges }: BottomTabBarProps & { names: string[]; user: any; badges: Record<string, number> }) {
  const current = state.routes[state.index]?.name;
  return (
    <View style={{
      width: 250, backgroundColor: Colors.white, borderRightWidth: 1, borderRightColor: '#EEF0E8',
      paddingHorizontal: 16, paddingVertical: 24, gap: 6,
    }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, marginBottom: 22 }}>
        <Image source={require('../../assets/images/logotipo.webp')} style={{ width: 34, height: 34 }} resizeMode="contain" />
        <Text style={{ fontSize: 18, fontFamily: Fonts.extrabold, color: Colors.ink }}>Red de Vida</Text>
      </View>
      {names.map(name => {
        const tab = TABS.find(t => t.name === name)!;
        const route = state.routes.find(r => r.name === name);
        if (!route) return null;
        const on = current === name;
        return (
          <TutorialTarget key={name} id={`tab-${name}`}>
          <TouchableOpacity
            onPress={() => {
              const e = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
              if (!on && !e.defaultPrevented) navigateToTab(route.key);
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            style={{
              flexDirection: 'row', alignItems: 'center', gap: 12,
              paddingHorizontal: 14, minHeight: 46, borderRadius: 14,
              backgroundColor: on ? Colors.primary : 'transparent',
            }}
          >
            <tab.Icon size={19} color={on ? Colors.ink : '#6B6E66'} />
            <Text style={{ flex: 1, fontSize: 15, fontFamily: on ? Fonts.bold : Fonts.semibold, color: on ? Colors.ink : '#4A4D45' }}>{tab.title}</Text>
            {!!badges[name] && (
              <View style={{ minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? Colors.ink : Colors.primary }}>
                <Text style={{ fontSize: 12, fontFamily: Fonts.extrabold, color: on ? Colors.white : Colors.ink }}>{badges[name] > 99 ? '99+' : badges[name]}</Text>
              </View>
            )}
          </TouchableOpacity>
          </TutorialTarget>
        );
      })}
      <View style={{ flex: 1 }} />
      {/* Tu foto y nombre: al tocarlos se abre el panel de perfil */}
      {user && (
        <TutorialTarget id="profile-side">
        <ProfileButton user={user} anchor="bottom-left">
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 18, backgroundColor: current === 'profile' ? Colors.primary : Colors.primaryLight }}>
            <Avatar name={user.name} size={38} uri={user.avatar} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ fontSize: 14, fontFamily: Fonts.bold, color: Colors.ink }} numberOfLines={1}>{user.name}</Text>
              <Text style={{ fontSize: 12, fontFamily: Fonts.regular, color: Colors.textSecondary }}>
                {user.role === 'admin' ? 'Entrenadora' : 'Cliente'} · Ver perfil
              </Text>
            </View>
            <ChevronUp size={18} color={Colors.textSecondary} />
          </View>
        </ProfileButton>
        </TutorialTarget>
      )}
    </View>
  );
}

export default function TabsLayout() {
  const router = useRouter();
  const wide = useWide() && Platform.OS === 'web';
  const [user, setUser] = useState<any | null>(null);
  const [ready, setReady] = useState(false);
  const [loggedOut, setLoggedOut] = useState(false);
  const [unread, setUnread] = useState(0);
  const [aviso, setAviso] = useState<string | undefined>(undefined); // por qué se cerró la sesión (cuenta caducada…)
  // El tutorial siempre empieza en Inicio
  const goHome = useCallback(() => router.navigate('/(tabs)/inicio'), [router]);

  // Globo de la pestaña Chat: mensajes sin leer (se comprueba cada 20 s con la app a la vista)
  const checkUnread = () => { getChatUnread().then(setUnread).catch(() => {}); };
  useEffect(() => { if (user) checkUnread(); }, [user]);
  useEffect(() => onChatChanged(checkUnread), []);  // al leer o enviar en el chat, se actualiza ya
  usePolling(checkUnread, 20000, !!user);

  // Si con la app abierta alguna petición recibe un 401, se vuelve al login
  useEffect(() => {
    // Si es porque la cuenta ya no está activa, el login explica por qué
    setOnUnauthorized(reason => {
      const aviso = reason === 'Suscripción caducada' ? 'caducada' : reason === 'Cuenta no activa' ? 'inactiva' : undefined;
      setAviso(aviso);
      router.replace(aviso ? { pathname: '/auth/login', params: { aviso } } : '/auth/login');
    });
    return () => setOnUnauthorized(null);
  }, []);

  // Puerta de entrada: cualquier camino hacia las pestañas pasa por aquí
  useEffect(() => {
    getMe()
      .then(setUser)
      .catch(async () => {
        // Sin token (o rechazado, que authFetch ya borró) → login.
        // Si solo falló la red, el token sigue y se deja entrar.
        if (!(await getToken())) setLoggedOut(true);
        setUser(null);
      })
      .finally(() => setReady(true));
  }, []);

  if (!ready) return null;
  if (loggedOut) {
    return <Redirect href={aviso ? { pathname: '/auth/login', params: { aviso } } : '/auth/login'} />;
  }

  const isAdmin = user?.role === 'admin';
  const names = visibleTabs(isAdmin);

  return (
    <View style={{ flex: 1 }}>
    <Tabs
      tabBar={wide ? props => <Sidebar {...props} names={names} user={user} badges={{ chat: unread }} /> : undefined}
      screenOptions={{
        headerShown: false,
        tabBarPosition: wide ? 'left' : 'bottom',
        sceneStyle: { backgroundColor: Colors.background },

        tabBarActiveTintColor: Colors.ink,
        tabBarInactiveTintColor: '#8A8D84',

        // Barra blanca a todo lo ancho; la pestaña activa lleva una pastilla lima
        tabBarStyle: {
          height: 80,
          backgroundColor: '#FFFFFF',
          borderTopWidth: 1,
          borderTopColor: '#EEF0E8',
          paddingTop: 8,
          paddingBottom: 12,
        },

        // Hasta cinco pestañas en el móvil: letra un poco más pequeña para que "Calendario" quepa entero
        tabBarLabelStyle: {
          fontSize: 10.5,
          letterSpacing: -0.2,
          fontFamily: Fonts.semibold,
          marginTop: 2,
        },
      }}
      screenListeners={{
        // Al cambiar de pestaña se actualiza el globo (p. ej. al salir del chat, ya leído)
        state: () => { if (user) checkUnread(); },
      }}
    >
      {TABS.map(t => (
        <Tabs.Screen
          key={t.name}
          name={t.name}
          options={{
            title: t.title,
            // Las pestañas que no tocan se ocultan de la barra. Ojo: con "href: null" la pantalla queda
            // bloqueada (si se abre, te devuelve al inicio). Perfil y Actividad se abren desde accesos
            // directos (tu foto / Inicio), así que solo se les quita el botón de la barra.
            ...(names.includes(t.name) ? {}
              : OPEN_FROM_SHORTCUT.includes(t.name) ? { tabBarButton: () => null, tabBarItemStyle: { display: 'none' as const } }
              : { href: null }),
            tabBarBadge: t.name === 'chat' && unread > 0 ? (unread > 99 ? '99+' : unread) : undefined,
            tabBarBadgeStyle: { backgroundColor: Colors.ink, color: Colors.white, fontFamily: Fonts.bold, fontSize: 11 },
            tabBarIcon: ({ color, focused }) => (
              <TabIcon Icon={t.Icon} color={String(color)} focused={focused} />
            ),
            // Botones de la barra de abajo envueltos para que el tutorial sepa dónde están
            ...(names.includes(t.name) && {
              tabBarButton: (props: any) => (
                <TutorialTarget id={`tab-${t.name}`} style={{ flex: 1 }}>
                  <PlatformPressable {...props} />
                </TutorialTarget>
              ),
            }),
          }}
        />
      ))}
    </Tabs>
    {/* Tutorial de bienvenida para clientes (la primera vez, o desde «Ver tutorial de nuevo») */}
    <TutorialOverlay user={user} goHome={goHome} />
    </View>
  );
}
