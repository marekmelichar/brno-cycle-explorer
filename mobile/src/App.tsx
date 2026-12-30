import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as Sharing from 'expo-sharing';
import { currentLog, storedFile } from './log';
import { isRecording, ready, start, stop } from './recorder';
import { report, type Report } from './report';

const time = (ms: number) => {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
};
const pct = (x: number) => (x < 0 ? '?' : `${Math.round(x * 100)} %`);

function Row({ label, value, bad }: { label: string; value: string; bad?: boolean }) {
  return (
    <View style={styles.row}>
      <Text style={styles.label}>{label}</Text>
      <Text style={[styles.value, bad && styles.bad]}>{value}</Text>
    </View>
  );
}

function Results({ r }: { r: Report }) {
  return (
    <View>
      <Row label="Doba záznamu" value={time(r.elapsed)} />
      <Row label="Z toho na pozadí nebo zhasnuto" value={time(r.hidden)} />
      <Row label="Počet poloh" value={String(r.fixes)} bad={!r.fixes && r.elapsed > 60_000} />
      <Row label="Mezery nad 15 s" value={String(r.gaps.length)} bad={r.gaps.length > 0} />
      <Row label="Nejdelší mezera" value={r.longestGap ? time(r.longestGap) : 'žádná'} bad={r.longestGap > 0} />
      <Row label="Největší zpoždění polohy" value={time(r.longestDelay)} bad={r.longestDelay > 15_000} />
      <Row label="Vzdálenost" value={`${(r.distance / 1000).toFixed(1).replace('.', ',')} km`} />
      <Row label="Hlášky řečené / zadané" value={`${r.said} / ${r.asked}`} bad={r.asked - r.said > 1} />
      <Row label="Baterie" value={r.battery ? `${pct(r.battery.from)} → ${pct(r.battery.to)}` : '?'} />
      <Row label="Restarty aplikace" value={String(r.restarts)} bad={r.restarts > 0} />
      {r.errors.length > 0 && <Text style={styles.bad}>{r.errors[r.errors.length - 1]}</Text>}
    </View>
  );
}

export default function App() {
  const [on, setOn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [r, setR] = useState<Report | null>(null);
  const read = () => setR(currentLog().length ? report(currentLog(), Date.now()) : null);
  useEffect(() => {
    void ready.then(async () => {
      setOn(await isRecording().catch(() => false));
      read();
    });
  }, []);
  useEffect(() => {
    if (!on) return;
    const timer = setInterval(read, 2000);
    return () => clearInterval(timer);
  }, [on]);

  const toggle = async () => {
    setBusy(true);
    try {
      if (on) await stop();
      else {
        const problem = await start();
        if (problem) Alert.alert('Nejde to', problem);
      }
    } catch (e) {
      Alert.alert('Nejde to', e instanceof Error ? e.message : String(e));
    }
    setOn(await isRecording().catch(() => false));
    read();
    setBusy(false);
  };
  const share = async () => {
    try {
      const uri = await storedFile();
      if (uri) await Sharing.shareAsync(uri, { mimeType: 'text/plain', dialogTitle: 'Záznam zkoušky' });
    } catch (e) {
      Alert.alert('Sdílení se nepovedlo', e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.content}>
      <StatusBar style="light" />
      <Text style={styles.title}>Zkouška jízdy</Text>
      <Text style={styles.text}>Dej Začít, zhasni displej a jeď. Každou minutu uslyšíš, kolikátá právě je. Po návratu dej Ukončit a pošli záznam.</Text>
      <Pressable accessibilityRole="button" onPress={toggle} disabled={busy || on === null} style={({ pressed }) => [styles.button, on ? styles.stop : styles.start, (pressed || busy) && styles.dim]}>
        <Text style={[styles.buttonText, !on && styles.startText]}>{on ? 'Ukončit' : 'Začít'}</Text>
      </Pressable>
      {r && <Results r={r} />}
      {r && !on && (
        <Pressable accessibilityRole="button" onPress={share} style={({ pressed }) => [styles.button, styles.share, pressed && styles.dim]}>
          <Text style={styles.buttonText}>Sdílet záznam</Text>
        </Pressable>
      )}
      <Text style={styles.note}>V záznamu jsou časy, přesnost, rychlost, vzdálenosti, model telefonu a baterie. Místa, kudy jedeš, v něm nejsou.</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#141716' },
  content: { paddingHorizontal: 20, paddingTop: 72, paddingBottom: 48, gap: 20 },
  title: { color: '#f4f4ee', fontSize: 36, fontWeight: '800' },
  text: { color: '#f4f4ee', fontSize: 17, lineHeight: 24 },
  button: { minHeight: 64, borderRadius: 2, alignItems: 'center', justifyContent: 'center' },
  start: { backgroundColor: '#f4f4ee' },
  stop: { backgroundColor: '#d3122d' },
  share: { borderWidth: 1, borderColor: '#a7ada8' },
  dim: { opacity: 0.6 },
  buttonText: { color: '#fff', fontSize: 22, fontWeight: '700' },
  startText: { color: '#141716' },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 16, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderColor: '#59605b' },
  label: { color: '#b9beb9', fontSize: 16, flexShrink: 1 },
  value: { color: '#f4f4ee', fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'] },
  bad: { color: '#ff7a86' },
  note: { color: '#b9beb9', fontSize: 14, lineHeight: 20 },
});
