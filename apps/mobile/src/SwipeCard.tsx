import * as Haptics from 'expo-haptics';
import { forwardRef, useImperativeHandle, type ReactNode } from 'react';
import { StyleSheet, Text, useWindowDimensions } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { INK } from './theme';

export interface SwipeHandle { home(): void; fling(dir: 1 | -1): void }
/* Follows the finger 1:1, hands the release velocity to a spring, and lands where the flick was heading. */
export const SwipeCard = forwardRef<SwipeHandle, { children: ReactNode; onRight: () => void; onLeft: () => void }>(function SwipeCard({ children, onRight, onLeft }, ref) {
  const x = useSharedValue(0), width = useWindowDimensions().width, reduced = useReducedMotion();
  const off = width + 80;
  // Blueprint haptics: a light tick when the card crosses the decision line, a warning tap on discard.
  const commit = (dir: 1 | -1) => { if (dir < 0) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => undefined); (dir > 0 ? onRight : onLeft)(); };
  const tick = () => { void Haptics.selectionAsync().catch(() => undefined); };
  const armed = useSharedValue(0);
  const fling = (dir: 1 | -1, v = 0) => {
    'worklet';
    const done = (ok?: boolean) => { 'worklet'; if (ok) scheduleOnRN(commit, dir); };
    x.value = reduced ? withTiming(dir * off, { duration: 120 }, done) : withSpring(dir * off, { velocity: v, dampingRatio: 1, duration: 350, overshootClamping: true }, done);
  };
  useImperativeHandle(ref, () => ({
    home: () => { x.value = reduced ? withTiming(0, { duration: 120 }) : withSpring(0, { dampingRatio: 1, duration: 400 }); },
    fling: (dir) => fling(dir),
  }));
  const pan = usePanGesture({
    activeOffsetX: [-10, 10], failOffsetY: [-15, 15],
    onUpdate: (e) => {
      'worklet';
      x.value = e.translationX;
      const side = e.translationX > width * 0.3 ? 1 : e.translationX < -width * 0.3 ? -1 : 0;
      if (side !== armed.value) { armed.value = side; if (side !== 0) scheduleOnRN(tick); }
    },
    onDeactivate: (e) => {
      'worklet';
      armed.value = 0;
      // Where the card would come to rest if thrown: current position plus decaying velocity.
      const end = e.translationX + (e.velocityX / 1000) * 0.99 / 0.01;
      if (!e.canceled && end > width * 0.35 && e.translationX > 20) fling(1, e.velocityX);
      else if (!e.canceled && end < -width * 0.35 && e.translationX < -20) fling(-1, e.velocityX);
      else x.value = reduced ? withTiming(0, { duration: 120 }) : withSpring(0, { velocity: e.velocityX, dampingRatio: 0.8, duration: 400 });
    },
  });
  const card = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { rotate: `${x.value / 24}deg` }] }));
  const post = useAnimatedStyle(() => ({ opacity: interpolate(x.value, [0, 90], [0, 1], 'clamp') }));
  const del = useAnimatedStyle(() => ({ opacity: interpolate(x.value, [-90, 0], [1, 0], 'clamp') }));
  return (
    <GestureDetector gesture={pan}>
      <Animated.View testID="top-card" style={[StyleSheet.absoluteFill, { bottom: 24 }, card]}>
        {children}
        <Animated.View style={[st.hint, { left: 20 }, post]}><Text style={st.hintText}>Post</Text></Animated.View>
        <Animated.View style={[st.hint, { right: 20 }, del]}><Text style={st.hintText}>Delete</Text></Animated.View>
      </Animated.View>
    </GestureDetector>
  );
});
const st = StyleSheet.create({
  hint: { position: 'absolute', top: 56, paddingHorizontal: 14, paddingVertical: 6, borderRadius: 10, backgroundColor: INK },
  hintText: { color: '#fff', fontWeight: '700' },
});
