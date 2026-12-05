import { DEMO_LABEL, DEMO_TIMES, type DemoAt } from '@echo/shared/contracts';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { api } from './api';

/* Local demo server only (the server says so in /v1/me): a label on every screen it fills, and the
   "Before 9 PM / At 9 PM" switch. Nothing here holds sample data; it all comes from the local server. */
export function DemoBar({ at, onChange, run }: { at: DemoAt; onChange: (at: DemoAt) => void; run: (fn: () => Promise<unknown>) => Promise<void> }) {
  return (
    <View testID="demo" style={st.bar}>
      <Text accessibilityRole="text" accessibilityLiveRegion="polite" style={st.label}>{DEMO_LABEL}</Text>
      <View accessibilityRole="radiogroup" accessibilityLabel="Demo time" style={{ flexDirection: 'row', gap: 4 }}>
        {DEMO_TIMES.map(([k, label]) => (
          <Pressable key={k} testID={`demo-${k}`} accessibilityRole="radio" accessibilityState={{ checked: at === k }}
            onPress={() => void run(async () => { await api('PUT', '/v1/demo/clock', { at: k }); onChange(k); })}
            style={[st.btn, at === k && st.on]}>
            <Text style={[st.text, at === k && { color: '#ffffff' }]}>{label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
const st = StyleSheet.create({
  bar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 6, backgroundColor: '#f5c043' },
  label: { color: '#14171c', fontWeight: '700', fontSize: 13 },
  btn: { minHeight: 44, paddingHorizontal: 10, borderRadius: 12, borderWidth: 1.5, borderColor: '#14171c', justifyContent: 'center' },
  on: { backgroundColor: '#14171c' },
  text: { color: '#14171c', fontWeight: '600', fontSize: 13 },
});
