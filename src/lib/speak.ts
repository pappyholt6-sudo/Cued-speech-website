import type { TtsSession } from "@mintplex-labs/piper-tts-web";

const VOICE_ID = "en_US-lessac-medium";

let sessionPromise: Promise<TtsSession> | null = null;
let queue: Promise<unknown> = Promise.resolve();
let audio: AudioContext | null = null;
let playing: AudioBufferSourceNode | null = null;
let generation = 0;
let onStatus: ((message: string | null) => void) | null = null;

function context() {
  if (!audio) audio = new AudioContext();
  return audio;
}

function report(message: string | null) {
  onStatus?.(message);
}

/** Show download progress while the natural voice is fetched the first time. */
export function setSpeakerStatus(fn: ((message: string | null) => void) | null) {
  onStatus = fn;
}

function systemVoice(): SpeechSynthesisVoice | null {
  if (typeof speechSynthesis === "undefined") return null;
  const robotic = /espeak|festival|pico|compact|robot/i;
  return (
    speechSynthesis.getVoices().find((voice) => {
      if (!/^en(-|$)/i.test(voice.lang)) return false;
      return !robotic.test(voice.name) && !robotic.test(voice.voiceURI);
    }) ?? null
  );
}

function loadSession() {
  if (!sessionPromise) {
    sessionPromise = (async () => {
      report("Getting a natural voice ready…");
      const { TtsSession } = await import("@mintplex-labs/piper-tts-web");
      const session = await TtsSession.create({
        voiceId: VOICE_ID,
        progress: (progress) => {
          if (!progress.url.endsWith(".onnx")) return;
          if (progress.total > 0 && progress.loaded >= progress.total) {
            report("Starting the voice…");
            return;
          }
          if (progress.total > 0) {
            const pct = Math.min(99, Math.round((progress.loaded / progress.total) * 100));
            report(`Downloading a natural voice… ${pct}%`);
            return;
          }
          report("Downloading a natural voice…");
        },
      });
      report(null);
      return session;
    })().catch((error) => {
      sessionPromise = null;
      report(null);
      throw error;
    });
  }
  return sessionPromise;
}

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task);
  queue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function stopPlayback() {
  try {
    playing?.stop();
  } catch {
    /* already stopped */
  }
  playing = null;
  if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
}

/** Call from the Voice button click so audio is allowed to start. */
export function primeSpeaker() {
  const ctx = context();
  void ctx.resume();
  if (typeof speechSynthesis !== "undefined") speechSynthesis.getVoices();
  if (!systemVoice()) void loadSession().catch(() => {});
}

export function stopSpeaker() {
  generation += 1;
  stopPlayback();
  report(null);
}

function speakWithBrowser(text: string, speed: number, mine: number) {
  const voice = systemVoice();
  if (!voice) return false;
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.voice = voice;
  utterance.lang = voice.lang || "en-US";
  utterance.rate = Math.min(2, Math.max(0.5, speed));
  window.setTimeout(() => {
    if (mine !== generation) return;
    speechSynthesis.cancel();
    speechSynthesis.speak(utterance);
    if (speechSynthesis.paused) speechSynthesis.resume();
  }, 40);
  return true;
}

/** Speak text aloud. Uses a real browser voice when one exists, otherwise a natural voice in the page. */
export async function speakAloud(text: string, speed = 1) {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return;
  const mine = ++generation;
  stopPlayback();
  if (speakWithBrowser(clean, speed, mine)) return;
  const session = await loadSession();
  if (mine !== generation) return;
  const ctx = context();
  if (ctx.state === "suspended") await ctx.resume();
  const wav = await enqueue(async () => {
    if (mine !== generation) return null;
    return session.predict(clean);
  });
  if (mine !== generation || !wav) return;
  if (ctx.state === "suspended") await ctx.resume();
  if (mine !== generation) return;
  const buffer = await ctx.decodeAudioData(await wav.arrayBuffer());
  if (mine !== generation) return;
  const node = ctx.createBufferSource();
  node.buffer = buffer;
  node.playbackRate.value = Math.min(2, Math.max(0.5, speed));
  node.connect(ctx.destination);
  playing = node;
  node.onended = () => {
    if (playing === node) playing = null;
  };
  node.start();
}
