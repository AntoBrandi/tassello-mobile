// Adding a robot: where it is, whether it is the right one, and signing in on
// it, once. A code scanned here does it all; one that came from outside the app,
// where anyone may have made it, is confirmed first.

import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';

import { isEncrypted, parseAddress } from '../robots/address';
import { contractProblem } from '../robots/robot';
import type { Candidate, RobotList } from '../robots/robot_list';
import { Button, Field, Notice } from './parts';
import { useTheme } from './theme';

function message(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

// Eight groups are enough to compare by eye
function shortFingerprint(fingerprint: string): string {
  return (fingerprint.slice(0, 32).match(/.{4}/g) ?? []).join(' ');
}

// Neither the phone nor a code vouches for it
function unknownCertificate({ fingerprint, trusted, vouched }: Candidate): boolean {
  return fingerprint !== null && !trusted && !vouched;
}

export function AddRobotScreen({
  list,
  address: given,
  link,
  allow,
  scan,
  onDemo,
  onDone,
}: {
  list: RobotList;
  // Of a robot found nearby
  address: string | null;
  // A code opened from outside the app
  link: string | null;
  // Asks to reach the phone's networks, unless it may already
  allow: () => Promise<boolean>;
  // Shows the camera, and answers what the code it saw says; null: none
  scan: () => Promise<string | null>;
  // Opens the demo robot; null: there is none
  onDemo: (() => void) | null;
  onDone: () => void;
}) {
  const theme = useTheme();
  const [typed, setTyped] = useState(given ?? '');
  const [candidate, setCandidate] = useState<Candidate | null>(null);
  // Its certificate, which no authority vouches for, confirmed by the user
  const [confirmed, setConfirmed] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const attempt = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };

  // Where the phone does not allow it, robots seem not to answer
  const reach = async (find: () => Promise<Candidate | null>): Promise<Candidate | null> => {
    const allowed = await allow();
    try {
      return await find();
    } catch (e) {
      throw allowed ? e : new Error('Tassello may not reach devices on your networks: allow it in the phone’s settings');
    }
  };

  const find = (input: string) =>
    attempt(async () => {
      const address = parseAddress(input);
      if (!address) {
        throw new Error('That is not an address, such as 192.168.1.40 or robot.local:8080');
      }
      setCandidate(await reach(() => list.find(address)));
    });

  const findLink = async (text: string): Promise<Candidate> => {
    const found = await reach(() => list.findLink(text));
    if (!found) {
      throw new Error('That is not a robot’s code: it is on its page, in the account menu, Phones…');
    }
    setCandidate(found);
    return found;
  };

  const scanCode = () =>
    attempt(async () => {
      const text = await scan();
      const found = text === null ? null : await findLink(text);
      if (found?.code && !unknownCertificate(found)) {
        await list.add(found, { code: found.code });
        onDone();
      }
    });

  // Once: a code signs in once
  const begun = useRef(false);
  useEffect(() => {
    if (!begun.current) {
      begun.current = true;
      if (link) {
        void attempt(async () => void (await findLink(link)));
      } else if (given) {
        void find(given);
      }
    }
  });

  const signIn = (robot: Candidate) =>
    attempt(async () => {
      await list.add(robot, robot.code ? { code: robot.code } : robot.identity.auth ? { username, password } : null);
      onDone();
    });

  const asksCertificate = candidate !== null && unknownCertificate(candidate) && !confirmed;
  const problem = candidate && contractProblem(candidate.identity.contract);
  return (
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>
        {candidate ? candidate.identity.name : 'Add a robot'}
      </Text>
      {!candidate && (
        <>
          <Text style={[styles.text, { color: theme.muted }]}>
            Its code is on its page: account menu, Phones…, Add a phone. It signs you in too.
          </Text>
          <Button label="Scan its code" disabled={busy} onPress={() => void scanCode()} />
          <Text style={[styles.text, { color: theme.muted }]}>Or type where it is:</Text>

          <Field
            label="Address"
            placeholder="192.168.1.40"
            keyboardType="url"
            value={typed}
            onChangeText={setTyped}
            onSubmitEditing={() => void find(typed)}
          />
          <Button label="Continue" quiet busy={busy} disabled={!typed.trim()} onPress={() => void find(typed)} />
          {onDemo && (
            <>
              <Text style={[styles.text, { color: theme.muted }]}>No robot at hand?</Text>
              <Button label="Try a demo robot" quiet onPress={onDemo} />
            </>
          )}
        </>
      )}
      {candidate && problem && (
        <Notice tone="attention">
          {problem === 'app-outdated'
            ? 'This robot needs a newer app: update it first.'
            : 'This robot needs a newer Tassello: update it first.'}
        </Notice>
      )}
      {candidate && !problem && asksCertificate && (
        <>
          <Notice tone="attention">
            {`No authority vouches for this robot’s certificate. Check that it is the robot’s own, with whoever set it up. It starts with:\n\n${shortFingerprint(
              candidate.fingerprint ?? '',
            )}`}
          </Notice>
          <Button label="It is this robot’s" onPress={() => setConfirmed(true)} />
        </>
      )}
      {candidate && !problem && !asksCertificate && (
        <>
          <Text style={[styles.text, { color: theme.muted }]}>{`At ${candidate.address}`}</Text>

          {!isEncrypted(candidate.address) && (
            <Notice tone="attention">
              {`Not encrypted: others on the network could read what you send${candidate.code ? '' : ', the password included'}.`}
            </Notice>
          )}
          {candidate.identity.auth && !candidate.code && (
            <>
              <Field label="Username" autoComplete="username" value={username} onChangeText={setUsername} />
              <Field
                label="Password"
                autoComplete="current-password"
                secureTextEntry
                value={password}
                onChangeText={setPassword}
              />
            </>
          )}
          <Button
            label={candidate.identity.auth && !candidate.code ? 'Sign in' : 'Add this robot'}
            busy={busy}
            disabled={candidate.identity.auth && !candidate.code && (!username.trim() || !password)}
            onPress={() => void signIn(candidate)}
          />
        </>
      )}
      {error && <Notice tone="bad">{error}</Notice>}
      <Button label="Cancel" quiet onPress={onDone} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, gap: 16 },
  title: { fontSize: 24, fontWeight: '700' },
  text: { fontSize: 15, lineHeight: 21 },
});
