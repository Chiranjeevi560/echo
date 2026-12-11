import { useState } from 'react';
import { Linking, Text, View } from 'react-native';
import { HANDLE_HINT, handleProblem, type RecoveryUsed } from '@echo/shared/contracts';
import { api, API_URL, saveToken } from './api';
import { useTheme } from './theme';
import { Btn, Field, Sheet, T, Toggle } from './ui';

type Run = (fn: () => Promise<unknown>) => Promise<void>;
/* Signs in with a recovery code. Works in store builds too: it is a real credential (ADR 0005). Using one signs out
   every other session and replaces all the codes (ID-02), so the ten new ones are shown before the app opens. */
export function RecoverySignIn({ onDone, run }: { onDone: () => Promise<void>; run: Run }) {
  const [open, setOpen] = useState(false), [handle, setHandle] = useState(''), [code, setCode] = useState(''), [left, setLeft] = useState(false), [codes, setCodes] = useState<string[] | null>(null);
  const t = useTheme(), finish = () => void run(async () => { setCodes(null); await onDone(); });
  const problem = handleProblem(handle, left);
  return (
    <>
      <Btn quiet testID="recover" label="Use a recovery code" onPress={() => setOpen(true)} />
      <Sheet title="Use a recovery code" visible={open} onClose={() => setOpen(false)}>
        <Field testID="r-handle" label="Handle" value={handle} hint={HANDLE_HINT} error={problem} onChangeText={setHandle} onBlur={() => setLeft(true)} autoCapitalize="none" maxLength={20} />
        <Field label="Recovery code" value={code} onChangeText={setCode} autoCapitalize="characters" placeholder="XXXX-XXXX-XXXX-XXXX" maxLength={24} />
        <T kind="small" muted>Each code works once.</T>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <View style={{ flex: 1 }}><Btn quiet label="Cancel" onPress={() => setOpen(false)} /></View>
          <View style={{ flex: 1 }}><Btn testID="recover-go" label="Sign in" disabled={handleProblem(handle, true) !== null || code.length < 16} onPress={() => void run(async () => {
            const r = await api<RecoveryUsed>('POST', '/v1/auth/recovery/use', { handle: handle.trim(), code, client: 'mobile' });
            await saveToken(r.token!); setOpen(false); setCodes(r.codes);
          })} /></View>
        </View>
      </Sheet>
      <Sheet title="Your new recovery codes" visible={codes !== null} onClose={finish} scrimCloses={false}>
        <T>You are signed in here and signed out everywhere else. Your old codes no longer work: these ten replace them. Keep them somewhere safe, they are shown only now.</T>
        <View testID="new-codes">{codes?.map((c) => <Text key={c} selectable style={{ color: t.fg, fontSize: 18, fontWeight: '600', fontVariant: ['tabular-nums'], lineHeight: 30 }}>{c}</Text>)}</View>
        <Btn testID="saved-codes" label="I saved them" onPress={finish} />
      </Sheet>
    </>
  );
}

/* The agreement shown at sign-up and again whenever the terms change. */
export function TermsToggle({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <>
      <Toggle testID="terms" label="I agree to the community guidelines and terms" text="Echo does not tolerate abuse or objectionable content." value={value} onChange={onChange} />
      <Btn quiet small label="Read the guidelines and terms" onPress={() => void Linking.openURL(`${API_URL}/guidelines`)} />
    </>
  );
}
