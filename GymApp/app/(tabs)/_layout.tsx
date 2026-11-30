import { Tabs, Redirect, useRouter } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/tabs';
import React, { useEffect, useState } from 'react';
import { Image, Platform, Text, TouchableOpacity, View } from 'react-native';
import { Colors, Fonts } from '../../constants/colors';
import { getMe, getToken, setOnUnauthorized } from '../../services/api';
import { Avatar, useWide } from '../../components/ui/kit';

import {
  House,
  CalendarDays,
  Dumbbell,
  Repeat,
  Activity,
  User,
  BarChart3,
  Users,
  LibraryBig,
} from 'lucide-react-native';

type IconT = React.ComponentType<{ size?: number; color?: string }>;

// Todas las pestañas, en el orden en que se ven
const TABS: { name: string; title: string; Icon: IconT }[] = [
  { name: 'clients', title: 'Clientes', Icon: Users },
  { name: 'inicio', title: 'Inicio', Icon: House },
  { name: 'calendar', title: 'Calendario', Icon: CalendarDays },
  { name: 'progress', title: 'Progreso', Icon: BarChart3 },
  { name: 'library', title: 'Librería', Icon: LibraryBig },
  { name: 'routines', title: 'Rutinas', Icon: Repeat },
  { name: 'exercises', title: 'Ejercicios', Icon: Dumbbell },
  { name: 'activity', title: 'Actividad', Icon: Activity },
  { name: 'profile', title: 'Perfil', Icon: User },
];

// Qué pestañas se ven según quién entra. Rutinas y Ejercicios están juntas en "Librería"
// (sus pantallas siguen existiendo, pero se abren desde allí).
// Actividad: la entrenadora la tiene siempre como pestaña (ve las carreras y paseos de sus clientes).
// Los clientes la abren desde Inicio, y solo en el móvil (en la web no tiene sentido sin GPS).
function visibleTabs(isAdmin: boolean) {
  return isAdmin
    ? ['clients', 'calendar', 'library', 'activity', 'profile']
    : ['inicio', 'calendar', 'progress', 'library', 'profile'];
}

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
function Sidebar({ state, emitter, navigateToTab, names, user }: BottomTabBarProps & { names: string[]; user: any }) {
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
          <TouchableOpacity
            key={name}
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
            <Text style={{ fontSize: 15, fontFamily: on ? Fonts.bold : Fonts.semibold, color: on ? Colors.ink : '#4A4D45' }}>{tab.title}</Text>
          </TouchableOpacity>
        );
      })}
      <View style={{ flex: 1 }} />
      {user && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 18, backgroundColor: Colors.primaryLight }}>
          <Avatar name={user.name} size={38} uri={user.avatar} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={{ fontSize: 14, fontFamily: Fonts.bold, color: Colors.ink }} numberOfLines={1}>{user.name}</Text>
            <Text style={{ fontSize: 12, fontFamily: Fonts.regular, color: Colors.textSecondary }}>
              {user.role === 'admin' ? 'Entrenadora' : 'Cliente'}
            </Text>
          </View>
        </View>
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

  // Si con la app abierta alguna petición recibe un 401, se vuelve al login
  useEffect(() => {
    setOnUnauthorized(() => router.replace('/auth/login'));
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
  if (loggedOut) return <Redirect href="/auth/login" />;

  const isAdmin = user?.role === 'admin';
  const names = visibleTabs(isAdmin);

  return (
    <Tabs
      tabBar={wide ? props => <Sidebar {...props} names={names} user={user} /> : undefined}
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

        tabBarLabelStyle: {
          fontSize: 11,
          fontFamily: Fonts.semibold,
          marginTop: 2,
        },
      }}
    >
      {TABS.map(t => (
        <Tabs.Screen
          key={t.name}
          name={t.name}
          options={{
            title: t.title,
            // las pestañas que no tocan se ocultan de la barra, pero se pueden abrir desde accesos directos
            href: names.includes(t.name) ? undefined : null,
            tabBarIcon: ({ color, focused }) => (
              <TabIcon Icon={t.Icon} color={String(color)} focused={focused} />
            ),
          }}
        />
      ))}
    </Tabs>
  );
}
