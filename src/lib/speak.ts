import { createEspeak, toFloat32, type Espeak } from "@spelling-creator/spellophone/browser";

let engine: Promise<Espeak> | null = null;
let audio: AudioContext | null = null;
let playing: AudioBufferSourceNode | null = null;
let generation = 0;

function context() {
  if (!audio) audio = new AudioContext();
  return audio;
}

function loadEngine() {
  if (!engine) {
    engine = createEspeak({
      dataUrl: `${import.meta.env.BASE_URL}espeak-ng-data/`,
      languages: ["en"],
    });
  }
  return engine;
}

function systemVoice(): SpeechSynthesisVoice | null {
  if (typeof speechSynthesis === "undefined") return null;
  const voices = speechSynthesis.getVoices();
  return voices.find((v) => /^en(-|$)/i.test(v.lang)) ?? null;
}

/** Call from the Voice button click so audio is allowed to start. */
export function primeSpeaker() {
  const ctx = context();
  void ctx.resume();
  void loadEngine();
  if (typeof speechSynthesis !== "undefined") speechSynthesis.getVoices();
}

export function stopSpeaker() {
  generation += 1;
  try {
    playing?.stop();
  } catch {
    /* already stopped */
  }
  playing = null;
  if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
}

function speakWithBrowser(text: string, speed: number, mine: number) {
  const voice = systemVoice();
  if (!voice) return false;
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.voice = voice;
  utterance.lang = voice.lang || "en-US";
  utterance.rate = Math.min(1.8, Math.max(0.7, speed));
  window.setTimeout(() => {
    if (mine !== generation) return;
    speechSynthesis.cancel();
    speechSynthesis.speak(utterance);
    if (speechSynthesis.paused) speechSynthesis.resume();
  }, 40);
  return true;
}

/** Speak text aloud. Uses a browser voice when one exists, otherwise eSpeak in the page. */
export async function speakAloud(text: string, speed = 1) {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return;
  const mine = ++generation;
  if (speakWithBrowser(clean, speed, mine)) return;
  const espeak = await loadEngine();
  if (mine !== generation) return;
  const rate = Math.round(Math.min(450, Math.max(80, 175 * speed)));
  const result = espeak.synthesize(clean, { voice: "en-us", rate });
  if (mine !== generation || result.samples.length === 0) return;
  const ctx = context();
  if (ctx.state === "suspended") await ctx.resume();
  if (mine !== generation) return;
  const buffer = ctx.createBuffer(1, result.samples.length, result.sampleRate);
  buffer.copyToChannel(toFloat32(result.samples), 0);
  const node = ctx.createBufferSource();
  node.buffer = buffer;
  node.connect(ctx.destination);
  playing = node;
  node.onended = () => {
    if (playing === node) playing = null;
  };
  node.start();
}
