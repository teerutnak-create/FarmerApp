// ส่วนประกอบพื้นฐานที่รองรับธีมมืด (ใช้แทนของ react-native ได้เลย)
import { forwardRef } from 'react';
import {
  ActivityIndicator as RNActivityIndicator,
  KeyboardAvoidingView as RNKeyboardAvoidingView,
  SafeAreaView as RNSafeAreaView,
  ScrollView as RNScrollView,
  Switch as RNSwitch,
  View as RNView,
} from 'react-native';
import { mapColor, mapStyle, useThemeMode } from './theme';

export const View = forwardRef(function View({ style, ...props }, ref) {
  const dark = useThemeMode() === 'dark';
  return <RNView ref={ref} {...props} style={dark ? mapStyle(style) : style} />;
});

export const SafeAreaView = forwardRef(function SafeAreaView({ style, ...props }, ref) {
  const dark = useThemeMode() === 'dark';
  return <RNSafeAreaView ref={ref} {...props} style={dark ? mapStyle(style) : style} />;
});

export const KeyboardAvoidingView = forwardRef(function KeyboardAvoidingView({ style, ...props }, ref) {
  const dark = useThemeMode() === 'dark';
  return <RNKeyboardAvoidingView ref={ref} {...props} style={dark ? mapStyle(style) : style} />;
});

export const ScrollView = forwardRef(function ScrollView({ style, contentContainerStyle, ...props }, ref) {
  const dark = useThemeMode() === 'dark';
  return (
    <RNScrollView
      ref={ref}
      {...props}
      style={dark ? mapStyle(style) : style}
      contentContainerStyle={dark ? mapStyle(contentContainerStyle) : contentContainerStyle}
    />
  );
});

export const Switch = forwardRef(function Switch({ trackColor, thumbColor, ...props }, ref) {
  const dark = useThemeMode() === 'dark';
  const track = dark && trackColor
    ? { ...trackColor, false: trackColor.false ? mapColor(trackColor.false, 'bg') : trackColor.false }
    : trackColor;
  return <RNSwitch ref={ref} {...props} trackColor={track} thumbColor={thumbColor} />;
});

export const ActivityIndicator = forwardRef(function ActivityIndicator({ color, ...props }, ref) {
  const dark = useThemeMode() === 'dark';
  return <RNActivityIndicator ref={ref} {...props} color={dark && color ? mapColor(color, 'text') : color} />;
});
