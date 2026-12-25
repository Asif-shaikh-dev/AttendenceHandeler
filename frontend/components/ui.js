// The building blocks every screen uses.
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, TextInput, View,
} from 'react-native';
import Animated, {
  FadeIn, FadeInDown, FadeOut, LinearTransition, SlideInDown, SlideOutDown,
  useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSequence, withSpring, withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import Toast from 'react-native-toast-message';
import { FONT, useTheme } from '../theme';

// ---- Text ----

const TEXT = {
  display: { fontFamily: FONT.bold, fontSize: 44, lineHeight: 50, letterSpacing: -1 },
  title: { fontFamily: FONT.bold, fontSize: 27, lineHeight: 33, letterSpacing: -0.4 },
  heading: { fontFamily: FONT.semibold, fontSize: 19, lineHeight: 25 },
  strong: { fontFamily: FONT.semibold, fontSize: 16, lineHeight: 22 },
  body: { fontFamily: FONT.regular, fontSize: 16, lineHeight: 23 },
  small: { fontFamily: FONT.medium, fontSize: 14, lineHeight: 19 },
};

// `color` is a theme colour name or a plain colour.
export function Txt({ kind = 'body', color = 'text', center, style, ...rest }) {
  const theme = useTheme();
  return (
    <Text
      {...rest}
      maxFontSizeMultiplier={1.4}
      style={[TEXT[kind], { color: theme[color] || color }, center && { textAlign: 'center' }, style]}
    />
  );
}

// ---- Motion (switches itself off when the phone is set to reduce motion) ----

// Content arriving one after another. `order` is its place in line.
export const Enter = ({ order = 0, style, children }) => (
  <Animated.View
    entering={FadeInDown.duration(280).delay(Math.min(order, 8) * 45)}
    layout={LinearTransition.duration(220)}
    style={style}
  >
    {children}
  </Animated.View>
);

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

// A button that gives slightly under the finger.
export function Press({ style, children, ...rest }) {
  const scale = useSharedValue(1);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <AnimatedPressable
      accessibilityRole="button"
      {...rest}
      onPressIn={() => { scale.value = withTiming(0.97, { duration: 90 }); }}
      onPressOut={() => { scale.value = withSpring(1, { damping: 15, stiffness: 300 }); }}
      style={[style, animated]}
    >
      {children}
    </AnimatedPressable>
  );
}

// ---- Page ----

export function Screen({ children, footer, refreshControl, inTabs }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const bottom = inTabs ? 0 : insets.bottom;
  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <StatusBar style={theme.isDark ? 'light' : 'dark'} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView
          contentContainerStyle={{
            paddingTop: insets.top + 12, paddingHorizontal: 20, paddingBottom: (footer ? 0 : bottom) + 28,
          }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          refreshControl={refreshControl}
        >
          {children}
        </ScrollView>
        {footer && (
          <View
            style={{
              paddingHorizontal: 20, paddingTop: inTabs ? 8 : 12, paddingBottom: inTabs ? 8 : bottom + 14, gap: 10,
              backgroundColor: theme.surface, borderTopWidth: 1, borderTopColor: theme.border,
            }}
          >
            {footer}
          </View>
        )}
      </KeyboardAvoidingView>
    </View>
  );
}

export function IconButton({ icon, label, onPress, color, background, disabled }) {
  const theme = useTheme();
  return (
    <Press
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      style={{
        width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center',
        backgroundColor: background || theme.sunken, opacity: disabled ? 0.4 : 1,
      }}
    >
      <Ionicons name={icon} size={21} color={color || theme.text} />
    </Press>
  );
}

export const TopBar = ({ onBack, right }) => (
  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, minHeight: 44 }}>
    {onBack ? <IconButton icon="arrow-back" label="Go back" onPress={onBack} /> : <View />}
    <View style={{ flexDirection: 'row', gap: 8 }}>{right}</View>
  </View>
);

export const Section = ({ title, action, children }) => (
  <View style={{ marginTop: 30 }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, gap: 12 }}>
      <Txt kind="heading" accessibilityRole="header">{title}</Txt>
      {action}
    </View>
    {children}
  </View>
);

// A box around rows that belong together.
export function Card({ style, children }) {
  const theme = useTheme();
  return (
    <View style={[{ ...theme.card, borderRadius: theme.radius.medium, paddingHorizontal: 16, paddingVertical: 4 }, style]}>
      {children}
    </View>
  );
}

// ---- Controls ----

export function Button({ title, icon, onPress, kind = 'primary', loading, disabled, style }) {
  const theme = useTheme();
  const [background, color] = {
    primary: [theme.primary, theme.onPrimary],
    soft: [theme.primarySoft, theme.onPrimarySoft],
    plain: [theme.sunken, theme.text],
    danger: [theme.absentSoft, theme.absent],
  }[kind];
  return (
    <Press
      onPress={onPress}
      disabled={Boolean(disabled || loading)}
      accessibilityState={{ disabled: Boolean(disabled || loading), busy: Boolean(loading) }}
      style={[{
        minHeight: 52, borderRadius: theme.radius.medium, paddingHorizontal: 18, paddingVertical: 12, gap: 8,
        flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
        backgroundColor: background, opacity: disabled && !loading ? 0.45 : 1,
      }, style]}
    >
      {loading ? <ActivityIndicator color={color} /> : icon && <Ionicons name={icon} size={20} color={color} />}
      <Txt kind="strong" color={color} center style={{ flexShrink: 1 }}>{title}</Txt>
    </Press>
  );
}

export const LinkButton = ({ title, onPress, color = 'primary', disabled }) => (
  <Pressable accessibilityRole="button" onPress={onPress} disabled={disabled} hitSlop={10} style={{ paddingVertical: 8 }}>
    <Txt kind="strong" color={color}>{title}</Txt>
  </Pressable>
);

export function Field({ label, password, ...rest }) {
  const theme = useTheme();
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(true);
  return (
    <View style={{ marginBottom: 16 }}>
      <Txt kind="small" color="muted" style={{ marginBottom: 6 }}>{label}</Txt>
      <View
        style={{
          flexDirection: 'row', alignItems: 'center', minHeight: 52, borderRadius: theme.radius.small,
          backgroundColor: theme.surface, borderWidth: 1.5, borderColor: focused ? theme.primary : theme.border,
        }}
      >
        <TextInput
          accessibilityLabel={label}
          placeholderTextColor={theme.muted}
          selectionColor={theme.primary}
          secureTextEntry={password && hidden}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={[
            { flex: 1, paddingHorizontal: 14, paddingVertical: 12, fontFamily: FONT.medium, fontSize: 16, color: theme.text },
            Platform.OS === 'web' && { outlineStyle: 'none' },
          ]}
          {...rest}
        />
        {password && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={hidden ? 'Show password' : 'Hide password'}
            onPress={() => setHidden(!hidden)}
            hitSlop={8}
            style={{ padding: 12 }}
          >
            <Ionicons name={hidden ? 'eye-outline' : 'eye-off-outline'} size={21} color={theme.muted} />
          </Pressable>
        )}
      </View>
    </View>
  );
}

// A row of choices. `options` is [{ value, label }]; `value` may be a list when several can be picked.
export function Choices({ label, options, value, onChange }) {
  const theme = useTheme();
  return (
    <View style={{ marginBottom: 18 }}>
      {label && <Txt kind="small" color="muted" style={{ marginBottom: 8 }}>{label}</Txt>}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {options.map((o) => {
          const on = Array.isArray(value) ? value.includes(o.value) : value === o.value;
          return (
            <Press
              key={o.value}
              onPress={() => onChange(o.value)}
              accessibilityState={{ selected: on }}
              style={{
                minHeight: 46, minWidth: 54, paddingHorizontal: 16, borderRadius: theme.radius.small, borderWidth: 1.5,
                alignItems: 'center', justifyContent: 'center',
                backgroundColor: on ? theme.primary : theme.surface, borderColor: on ? theme.primary : theme.border,
              }}
            >
              <Txt kind="strong" color={on ? 'onPrimary' : 'text'}>{o.label}</Txt>
            </Press>
          );
        })}
      </View>
    </View>
  );
}

// Switches between views of the same page. `dark` is for use over the camera.
export function Tabs({ options, value, onChange, dark }) {
  const theme = useTheme();
  const [width, setWidth] = useState(0);
  const x = useSharedValue(0);
  const each = width ? (width - 8) / options.length : 0;
  const target = Math.max(0, options.findIndex((o) => o.value === value)) * each;
  useEffect(() => { x.value = withTiming(target, { duration: 200 }); }, [target, x]);
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return (
    <View
      accessibilityRole="tablist"
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={{ flexDirection: 'row', padding: 4, borderRadius: theme.radius.medium, backgroundColor: dark ? '#FFFFFF2E' : theme.sunken }}
    >
      <Animated.View
        style={[{
          position: 'absolute', top: 4, bottom: 4, left: 4, width: each, borderRadius: Math.max(theme.radius.medium - 4, 3),
          backgroundColor: dark ? '#FFFFFF' : theme.surface,
        }, thumb]}
      />
      {options.map((o) => {
        const on = o.value === value;
        const color = dark ? (on ? '#111113' : '#FFFFFF') : (on ? 'text' : 'muted');
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o.value)}
            style={{ flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
          >
            <Txt kind="small" color={color} style={{ fontFamily: FONT.semibold }}>{o.label}</Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

// ---- Feedback ----

// Attendance as a bar, with a mark at the 75% everyone must reach.
export function Meter({ percentage, color, track, mark, height = 8 }) {
  const theme = useTheme();
  const width = useSharedValue(0);
  useEffect(() => { width.value = withTiming(Math.min(100, Number(percentage) || 0), { duration: 700 }); }, [percentage, width]);
  const fill = useAnimatedStyle(() => ({ width: `${width.value}%` }));
  return (
    <View
      accessible
      accessibilityLabel={`${percentage}% attendance. 75% is required`}
      style={{ height: height + 8, justifyContent: 'center' }}
    >
      <View style={{ height, borderRadius: height, backgroundColor: track || theme.sunken, overflow: 'hidden' }}>
        <Animated.View style={[{ height, borderRadius: height, backgroundColor: color || theme.primary }, fill]} />
      </View>
      <View style={{ position: 'absolute', left: '75%', top: 0, bottom: 0, width: 2, borderRadius: 1, backgroundColor: mark || theme.text }} />
    </View>
  );
}

export function Pill({ text, icon, tone = 'plain' }) {
  const theme = useTheme();
  const [background, color] = {
    plain: [theme.sunken, theme.text],
    primary: [theme.primarySoft, theme.onPrimarySoft],
    present: [theme.presentSoft, theme.present],
    absent: [theme.absentSoft, theme.absent],
    partial: [theme.partialSoft, theme.partial],
  }[tone];
  return (
    <View
      style={{
        flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 5,
        paddingHorizontal: 10, paddingVertical: 5, borderRadius: 20, backgroundColor: background,
      }}
    >
      {icon && <Ionicons name={icon} size={14} color={color} />}
      <Txt kind="small" color={color}>{text}</Txt>
    </View>
  );
}

export function Empty({ icon, title, text, children }) {
  const theme = useTheme();
  return (
    <Enter
      style={{
        alignItems: 'center', paddingVertical: 28, paddingHorizontal: 20, gap: 6,
        borderRadius: theme.radius.medium, borderWidth: 1.5, borderStyle: 'dashed', borderColor: theme.border,
      }}
    >
      <Ionicons name={icon} size={30} color={theme.muted} style={{ marginBottom: 4 }} />
      <Txt kind="strong" center>{title}</Txt>
      {text && <Txt kind="small" color="muted" center>{text}</Txt>}
      {children && <View style={{ marginTop: 12 }}>{children}</View>}
    </Enter>
  );
}

export const LoadError = ({ message, onRetry }) => (
  <Empty icon="cloud-offline-outline" title="Could not load this" text={message}>
    <Button title="Try again" icon="refresh" kind="soft" onPress={onRetry} />
  </Empty>
);

// Grey shapes in place of content that is still loading.
export function Loading({ rows = 3, height = 64 }) {
  const theme = useTheme();
  const still = useReducedMotion();
  const opacity = useSharedValue(1);
  useEffect(() => {
    if (!still) {
      opacity.value = withRepeat(withSequence(withTiming(0.45, { duration: 700 }), withTiming(1, { duration: 700 })), -1);
    }
  }, [still, opacity]);
  const pulse = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <Animated.View accessible accessibilityLabel="Loading" style={[{ gap: 10 }, pulse]}>
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={{ height, borderRadius: theme.radius.medium, backgroundColor: theme.sunken }} />
      ))}
    </Animated.View>
  );
}

// A question that slides up from the bottom. The answers are its children.
// `footer` stays in view while a long list scrolls.
export function Sheet({ open, title, text, onClose, footer, children }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [mounted, setMounted] = useState(open);
  const timer = useRef(null);
  useEffect(() => {
    clearTimeout(timer.current);
    if (open) setMounted(true);
    else timer.current = setTimeout(() => setMounted(false), 200); // let it slide away first
    return () => clearTimeout(timer.current);
  }, [open]);
  return (
    <Modal visible={Boolean(open || mounted)} transparent statusBarTranslucent animationType="none" onRequestClose={onClose}>
      {open && (
        <KeyboardAvoidingView behavior="padding" style={{ flex: 1, justifyContent: 'flex-end' }}>
          <Animated.View
            entering={FadeIn.duration(180)}
            exiting={FadeOut.duration(180)}
            style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
          >
            <Pressable accessibilityLabel="Close" onPress={onClose} style={{ flex: 1, backgroundColor: '#00000099' }} />
          </Animated.View>
          <Animated.View
            entering={SlideInDown.duration(260)}
            exiting={SlideOutDown.duration(180)}
            style={{
              backgroundColor: theme.surface, borderTopLeftRadius: theme.radius.large, borderTopRightRadius: theme.radius.large,
              maxHeight: '88%',
            }}
          >
            <ScrollView
              style={{ flexGrow: 0, flexShrink: 1 }}
              contentContainerStyle={{ padding: 24, paddingBottom: footer ? 14 : insets.bottom + 20, gap: 10 }}
              keyboardShouldPersistTaps="handled"
            >
              <Txt kind="title">{title}</Txt>
              {text ? <Txt color="muted" style={{ marginBottom: 10 }}>{text}</Txt> : null}
              {children}
            </ScrollView>
            {footer && (
              <View
                style={{
                  paddingHorizontal: 24, paddingTop: 12, paddingBottom: insets.bottom + 12, gap: 4,
                  borderTopWidth: 1, borderTopColor: theme.border,
                }}
              >
                {footer}
              </View>
            )}
          </Animated.View>
        </KeyboardAvoidingView>
      )}
      <Toast topOffset={56} />{/* messages would be hidden behind the sheet otherwise */}
    </Modal>
  );
}
