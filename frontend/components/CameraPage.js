// The full-screen camera used for marking attendance and registering a face.
import React from 'react';
import { ActivityIndicator, Image, StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme';
import { Button, Empty, IconButton, Loading, Press, Screen, TopBar, Txt } from './ui';

// A full page asking for something the phone has switched off.
export const NeedPermission = ({ icon, title, text, button, onPress, onBack }) => (
  <Screen>
    <TopBar onBack={onBack} />
    <Empty icon={icon} title={title} text={text}>
      <Button title={button} onPress={onPress} />
    </Empty>
  </Screen>
);

// `busy`: the photo is being checked. `loading`: something is still needed before a photo can be taken.
export function Shutter({ onPress, disabled, busy, loading }) {
  const theme = useTheme();
  return (
    <Press
      accessibilityLabel={loading ? 'Finding your location' : 'Take photo'}
      onPress={onPress}
      disabled={disabled || busy || loading}
      style={{
        width: 76, height: 76, borderRadius: 38, borderWidth: 4, borderColor: '#FFFFFF', alignSelf: 'center',
        alignItems: 'center', justifyContent: 'center', opacity: disabled && !busy && !loading ? 0.4 : 1,
      }}
    >
      <View
        style={{
          width: 60, height: 60, borderRadius: 30, backgroundColor: busy ? theme.primary : '#FFFFFF',
          alignItems: 'center', justifyContent: 'center',
        }}
      >
        {(busy || loading) && <ActivityIndicator color={busy ? theme.onPrimary : '#111113'} />}
      </View>
    </Press>
  );
}

// `action` is shown at the top right. `camera` comes from useCameraControls. `photo` replaces the live picture once it is taken.
export default function CameraPage({ title, subtitle, camera, photo, onQr, onBack, hint, action, children }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const faceMode = camera.facing === 'front';

  if (!permission) return <Screen><Loading rows={2} height={160} /></Screen>;
  if (!permission.granted) {
    return (
      <NeedPermission
        icon="camera-outline"
        title="Allow the camera"
        text="The camera checks your face and scans your teacher's QR code. If nothing happens when you tap, allow it in your phone's settings."
        button="Allow camera"
        onPress={requestPermission}
        onBack={onBack}
      />
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: '#111113' }}>
      <StatusBar style="light" />
      <View style={{ paddingTop: insets.top + 12, paddingHorizontal: 20, paddingBottom: 16, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <IconButton icon="arrow-back" label="Go back" onPress={onBack} color="#FFFFFF" background="#FFFFFF2E" />
        <View style={{ flex: 1 }}>
          <Txt kind="heading" color="#FFFFFF" numberOfLines={1}>{title}</Txt>
          {subtitle ? <Txt kind="small" color="#D9D9E0" numberOfLines={1}>{subtitle}</Txt> : null}
        </View>
        {action}
      </View>

      <View style={{ flex: 1, marginHorizontal: 12, borderRadius: theme.radius.large, overflow: 'hidden', backgroundColor: '#272A2D' }}>
        {photo ? (
          <Animated.View entering={FadeIn.duration(200)} style={StyleSheet.absoluteFill}>
            <Image source={{ uri: photo.uri }} style={{ flex: 1 }} resizeMode="cover" accessibilityLabel="The photo you took" />
          </Animated.View>
        ) : camera.cameraReady ? (
          <CameraView
            key={camera.cameraKey}
            ref={camera.cameraRef}
            style={StyleSheet.absoluteFill}
            facing={camera.facing}
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={onQr && !faceMode ? onQr : undefined}
          />
        ) : (
          <ActivityIndicator color="#FFFFFF" style={StyleSheet.absoluteFill} />
        )}

        {!photo && (
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
            <View
              style={{
                width: faceMode ? 210 : 230, height: faceMode ? 280 : 230, borderRadius: faceMode ? 140 : 28,
                borderWidth: 3, borderColor: '#FFFFFF',
              }}
            />
          </View>
        )}
        {hint && (
          <View pointerEvents="none" style={{ position: 'absolute', bottom: 16, left: 16, right: 16, alignItems: 'center' }}>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', backgroundColor: '#111113D9', borderRadius: 20, paddingHorizontal: 14, paddingVertical: 8 }}>
              {hint.icon && <Ionicons name={hint.icon} size={16} color="#FFFFFF" />}
              <Txt kind="small" color="#FFFFFF" center style={{ flexShrink: 1 }}>{hint.text}</Txt>
            </View>
          </View>
        )}
      </View>

      <View style={{ paddingHorizontal: 20, paddingTop: 18, paddingBottom: insets.bottom + 18, gap: 16 }}>{children}</View>
    </View>
  );
}
