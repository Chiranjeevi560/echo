import { useState } from 'react';
import { Linking, View } from 'react-native';
import { HANDLE_HINT, handleProblem } from '@echo/shared/contracts';
import { api, API_URL, saveToken } from './api';
import { Btn, Field, Sheet, T, Toggle } from './ui';

type Run = (fn: () => Promise<unknown>) => Promise<void>;
/* Signs in with a recovery code. Works in store builds too: it is a real credential (ADR 0005). */
export function RecoverySignIn({ onDone, run }: { onDone: () => Promise<void>; run: Run }) {
  const [open, setOpen] = useState(false), [handle, setHandle] = useState(''), [code, setCode] = useState(''), [left, setLeft] = useState(false);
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
            const r = await api<{ token: string }>('POST', '/v1/auth/recovery/use', { handle: handle.trim(), code, client: 'mobile' });
            await saveToken(r.token); setOpen(false); await onDone();
          })} /></View>
        </View>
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
