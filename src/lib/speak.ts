import type { TtsSession } from "@mintplex-labs/piper-tts-web";
import type { SpokenSyllable } from "./syllable";

const VOICE_ID = "en_US-lessac-medium";

let sessionPromise: Promise<TtsSession> | null = null;
let queue: Promise<unknown> = Promise.resolve();
let audio: AudioContext | null = null;
let playing: AudioBufferSourceNode | null = null;
let generation = 0;
let onStatus: ((message: string | null) => void) | null = null;
let armed: SpokenSyllable[] = [];
let armedBuffers: (AudioBuffer | null)[] = [];
let armToken = 0;
let playIndex = -1;
let playSpeed = 1;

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
  armToken += 1;
  playIndex = -1;
  stopPlayback();
  report(null);
}

/** Forget a cue that was waiting to start, without cutting off sound already playing. */
export function releaseCue() {
  playIndex = -1;
}

function rate(speed: number) {
  return Math.min(2, Math.max(0.5, speed));
}

function startBuffer(buffer: AudioBuffer, speed: number) {
  const mine = generation;
  const ctx = context();
  void ctx.resume().then(() => {
    if (mine !== generation) return;
    const node = ctx.createBufferSource();
    node.buffer = buffer;
    node.playbackRate.value = rate(speed);
    node.connect(ctx.destination);
    playing = node;
    node.onended = () => {
      if (playing === node) playing = null;
    };
    node.start();
    report(null);
  });
}

async function storeSyllable(session: TtsSession, index: number, token: number) {
  if (token !== armToken || armedBuffers[index]) return;
  const text = armed[index]?.piper;
  if (!text) {
    armedBuffers[index] = null;
    return;
  }
  const wav = await enqueue(async () => {
    if (token !== armToken) return null;
    return session.predict(text);
  });
  if (token !== armToken || !wav) return;
  const ctx = context();
  const buffer = await ctx.decodeAudioData(await wav.arrayBuffer());
  if (token !== armToken) return;
  armedBuffers[index] = buffer;
  if (playIndex === index) startBuffer(buffer, playSpeed);
}

/** Synthesize each cue's syllable ahead of the hand, in order. */
export function armSyllables(items: SpokenSyllable[]): Promise<void> {
  const token = ++armToken;
  armed = items;
  armedBuffers = items.map(() => null);
  playIndex = -1;
  if (!items.length || systemVoice()) return Promise.resolve();
  return (async () => {
    try {
      const session = await loadSession();
      for (let i = 0; i < items.length; i++) {
        if (token !== armToken) return;
        if (playIndex >= 0 && playIndex !== i && !armedBuffers[playIndex] && armed[playIndex]?.piper) {
          await storeSyllable(session, playIndex, token);
        }
        if (token !== armToken) return;
        if (!armedBuffers[i]) await storeSyllable(session, i, token);
      }
    } catch (error) {
      if (token !== armToken) return;
      throw error;
    }
  })();
}

/** Say the syllable for one cue. A syllable that is still rendering starts when it is ready. */
export function speakSyllable(index: number, speed: number) {
  playSpeed = speed;
  const mine = ++generation;
  stopPlayback();
  playIndex = index;
  const item = armed[index];
  if (!item) return;
  if (speakWithBrowser(item.plain, speed, mine)) {
    playIndex = -1;
    return;
  }
  const buffer = armedBuffers[index];
  if (buffer) startBuffer(buffer, speed);
}

/** Say a whole line of syllables in one breath. */
export function speakSyllableLine(items: SpokenSyllable[], speed = 1) {
  const text = items.map((item) => (systemVoice() ? item.plain : item.piper)).filter(Boolean).join(". ");
  return speakAloud(text, speed);
}

function speakWithBrowser(text: string, speed: number, mine: number) {
  const voice = systemVoice();
  if (!voice) return false;
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.voice = voice;
  utterance.lang = voice.lang || "en-US";
  utterance.rate = rate(speed);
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
  playIndex = -1;
  if (speakWithBrowser(clean, speed, mine)) return;
  const ctx = context();
  const wav = await enqueue(async () => {
    if (mine !== generation) return null;
    const session = await loadSession();
    if (mine !== generation) return null;
    if (ctx.state === "suspended") await ctx.resume();
    return session.predict(clean);
  });
  if (mine !== generation || !wav) return;
  if (ctx.state === "suspended") await ctx.resume();
  if (mine !== generation) return;
  const buffer = await ctx.decodeAudioData(await wav.arrayBuffer());
  if (mine !== generation) return;
  const node = ctx.createBufferSource();
  node.buffer = buffer;
  node.playbackRate.value = rate(speed);
  node.connect(ctx.destination);
  playing = node;
  node.onended = () => {
    if (playing === node) playing = null;
  };
  node.start();
}
