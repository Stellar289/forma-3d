import React, { useEffect } from 'react';
import { View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { DarkTheme, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useFonts, Outfit_300Light, Outfit_400Regular, Outfit_500Medium, Outfit_600SemiBold, Outfit_700Bold } from '@expo-google-fonts/outfit';
import { Unbounded_700Bold, Unbounded_800ExtraBold } from '@expo-google-fonts/unbounded';
import { StoreProvider } from './src/lib/store';
import TabBar from './src/components/TabBar';
import Home from './src/screens/Home';
import Library from './src/screens/Library';
import Keys from './src/screens/Keys';
import Create from './src/screens/Create';
import ModelScreen from './src/screens/Model';
import { C } from './src/theme';

const Stack = createNativeStackNavigator();
const Tabs = createBottomTabNavigator();

function TabsScreen() {
  return (
    <Tabs.Navigator id={undefined} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: C.bg } }} tabBar={(p) => <TabBar {...p} />}>
      <Tabs.Screen name="Home" component={Home} />
      <Tabs.Screen name="Library" component={Library} />
      <Tabs.Screen name="Keys" component={Keys} />
    </Tabs.Navigator>
  );
}

const theme = { ...DarkTheme, colors: { ...DarkTheme.colors, background: C.bg, card: C.bg, primary: C.accent, text: C.text, border: C.line } };

export default function App() {
  const [fontsLoaded] = useFonts({
    Outfit_300Light, Outfit_400Regular, Outfit_500Medium, Outfit_600SemiBold, Outfit_700Bold, Unbounded_700Bold, Unbounded_800ExtraBold,
  });
  useEffect(() => { SystemUI.setBackgroundColorAsync(C.bg).catch(() => {}); }, []);
  if (!fontsLoaded) return <View style={{ flex: 1, backgroundColor: C.bg }} />;
  return (
    <SafeAreaProvider>
      <StoreProvider>
        <NavigationContainer theme={theme}>
          <StatusBar style="light" />
          <Stack.Navigator id={undefined} screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.bg }, animation: 'fade_from_bottom' }}>
            <Stack.Screen name="Tabs" component={TabsScreen} />
            <Stack.Screen name="Create" component={Create} />
            <Stack.Screen name="Model" component={ModelScreen} options={{ animation: 'fade' }} />
          </Stack.Navigator>
        </NavigationContainer>
      </StoreProvider>
    </SafeAreaProvider>
  );
}
