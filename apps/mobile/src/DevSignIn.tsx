import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { COUNTRY_HINT, countryProblem, ERROR_TEXT, HANDLE_HINT, handleProblem, TERMS_VERSION } from '@echo/shared/contracts';
import { api, saveToken } from './api';
import { RecoverySignIn, TermsToggle } from './Recovery';
import { useTheme } from './theme';
import { Btn, Field, Screen, T, Toggle } from './ui';

/* Development builds only. Creates an account on a local server with no proof of identity. */
export function DevSignIn({ onDone, run }: { onDone: () => Promise<void>; run: (fn: () => Promise<unknown>) => Promise<void> }) {
  const t = useTheme(), inset = useSafeAreaInsets();
  const [handle, setHandle] = useState(''), [country, setCountry] = useState('IN'), [adult, setAdult] = useState(false), [terms, setTerms] = useState(false);
  // `left` marks fields the person has finished with, so "too short" waits until then; `taken` holds the server's answer.
  const [left, setLeft] = useState({ handle: false, country: false }), [taken, setTaken] = useState<string | null>(null);
  const handleError = taken ?? handleProblem(handle, left.handle), countryError = countryProblem(country, left.country);
  const ready = adult && terms && !handleProblem(handle, true) && !countryProblem(country, true);
  // Content scrolls under the home indicator instead of stopping at a hard edge above it.
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: t.bg }}>
      <Screen>
        <Text accessibilityRole="header" style={[st.logo, { fontSize: 56, color: t.fg, marginTop: 40 }]}>echo</Text>
        <T>What you are really into, one card a day.</T>
        <Field testID="handle" label="Handle" value={handle} hint={HANDLE_HINT} error={handleError} autoCapitalize="none" autoComplete="off" maxLength={20}
          onChangeText={(v) => { setHandle(v.toLowerCase()); setTaken(null); }} onBlur={() => setLeft((l) => ({ ...l, handle: true }))} />
        <Field testID="country" label="Country code" value={country} hint={COUNTRY_HINT} error={countryError} autoCapitalize="characters" maxLength={2}
          onChangeText={(v) => setCountry(v.toUpperCase())} onBlur={() => setLeft((l) => ({ ...l, country: true }))} />
        <Toggle testID="adult" label="I am 18 or older" text="Echo is for adults." value={adult} onChange={setAdult} />
        <TermsToggle value={terms} onChange={setTerms} />
        <Btn testID="create" label="Create account" disabled={!ready} onPress={() => void run(async () => {
          try {
            const r = await api<{ token: string }>('POST', '/v1/dev/session', { handle: handle.trim(), country, adult: true, terms: TERMS_VERSION, client: 'mobile' });
            await saveToken(r.token); await onDone();
          } catch (e) {
            // A taken handle is shown under the field it belongs to; anything else goes to the usual message.
            if ((e as Error).message === 'HANDLE_TAKEN') { setTaken(ERROR_TEXT.HANDLE_TAKEN ?? 'That handle is taken.'); return; }
            throw e;
          }
        })} />
        <RecoverySignIn onDone={onDone} run={run} />
        <T kind="small" muted>Development build: passkey sign-in arrives with hosting.</T>
        <View style={{ height: inset.bottom }} />
      </Screen>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({ logo: { fontSize: 24, fontWeight: '800', letterSpacing: -1 } });
