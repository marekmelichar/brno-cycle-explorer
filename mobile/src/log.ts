import { Directory, File, Paths } from 'expo-file-system';
import { parseLog, type Entry } from './report';

const folder = new Directory(Paths.document, 'logs');
let file: File | null = null;
let entries: Entry[] = [];
/** Writes one after another, so the lines stay in order. */
let queue: Promise<unknown> = Promise.resolve();

export const currentLog = () => entries;

export function newLog() {
  if (!folder.exists) folder.create({ intermediates: true });
  file = new File(folder, `cyklo-zkouska-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.jsonl`);
  file.create();
  entries = [];
}

/** The last recording, also after the system closed the app. */
export function openLastLog() {
  if (!folder.exists) return;
  const files = folder.list().filter((f): f is File => f instanceof File && f.name.endsWith('.jsonl'));
  file = files.sort((a, b) => a.name.localeCompare(b.name)).pop() ?? null;
  if (file) entries = parseLog(file.textSync());
}

export function write(entry: Entry) {
  if (!file) return;
  const to = file;
  entries.push(entry);
  queue = queue.then(() => to.write(`${JSON.stringify(entry)}\n`, { append: true })).catch(() => undefined);
}

export async function storedFile(): Promise<string | null> {
  await queue;
  return file?.uri ?? null;
}
