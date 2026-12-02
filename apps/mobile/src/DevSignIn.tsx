import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { TERMS_VERSION } from '@echo/shared/contracts';
import { api, saveToken } from './api';
import { RecoverySignIn, TermsToggle } from './Recovery';
import { useTheme } from './theme';
import { Btn, Field, Screen, T, Toggle } from './ui';

/* Development builds only. Creates an account on a local server with no proof of identity. */
export function DevSignIn({ onDone, run }: { onDone: () => Promise<void>; run: (fn: () => Promise<unknown>) => Promise<void> }) {
  const t = useTheme(), inset = useSafeAreaInsets();
  const [handle, setHandle] = useState(''), [country, setCountry] = useState('IN'), [adult, setAdult] = useState(false), [terms, setTerms] = useState(false);
  // Content scrolls under the home indicator instead of stopping at a hard edge above it.
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: t.bg }}>
      <Screen>
        <Text accessibilityRole="header" style={[st.logo, { fontSize: 56, color: t.fg, marginTop: 40 }]}>echo</Text>
        <T>What you are really into, one card a day.</T>
        <Field label="Handle" value={handle} onChangeText={setHandle} autoCapitalize="none" maxLength={20} />
        <T kind="small" muted>3 to 20 lowercase letters, numbers or underscores.</T>
        <Field label="Country code" value={country} onChangeText={(v) => setCountry(v.toUpperCase())} autoCapitalize="characters" maxLength={2} />
        <Toggle testID="adult" label="I am 18 or older" text="Echo is for adults." value={adult} onChange={setAdult} />
        <TermsToggle value={terms} onChange={setTerms} />
        <Btn testID="create" label="Create account" disabled={!adult || !terms} onPress={() => void run(async () => {
          const r = await api<{ token: string }>('POST', '/v1/dev/session', { handle: handle.trim(), country, adult: true, terms: TERMS_VERSION, client: 'mobile' });
          await saveToken(r.token); await onDone();
        })} />
        <RecoverySignIn onDone={onDone} run={run} />
        <T kind="small" muted>Development build: passkey sign-in arrives with hosting.</T>
        <View style={{ height: inset.bottom }} />
      </Screen>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({ logo: { fontSize: 24, fontWeight: '800', letterSpacing: -1 } });
