import { useEffect, useRef, useState } from "react";
import { useWords } from "../i18n/index.ts";
import { Flame } from "../lab/ui.tsx";

export type Sound = { blob: Blob; seconds: number };
// AAC first: every phone can play it, while older iPhones cannot play what Android records by default.
const KINDS = ["audio/mp4;codecs=mp4a.40.2", "audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"];
export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

/** Records a voice. The flame grows with it, and a ring shows how much time is left. */
export function Recorder({ most, again = false, disabled = false, onStart, onSound }: {
  most: number; again?: boolean; disabled?: boolean; onStart?: () => void; onSound: (sound: Sound) => void;
}) {
  const { t } = useWords();
  const [state, setState] = useState<"idle" | "asking" | "recording">("idle");
  const [problem, setProblem] = useState<"" | "denied" | "unsupported" | "short">("");
  const [passed, setPassed] = useState(0);
  const button = useRef<HTMLButtonElement>(null);
  const finish = useRef<(() => void) | null>(null);
  const gone = useRef(false);
  useEffect(() => { gone.current = false; return () => { gone.current = true; finish.current?.(); }; }, []);

  async function start() {
    setProblem("");
    const kind = "MediaRecorder" in window && KINDS.find((k) => MediaRecorder.isTypeSupported(k));
    if (!kind || !navigator.mediaDevices) return setProblem("unsupported");
    setState("asking");
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } });
    } catch {
      setState("idle");
      return setProblem("denied");
    }
    const close = () => stream.getTracks().forEach((track) => track.stop());
    if (gone.current) return close();
    onStart?.();
    const recorder = new MediaRecorder(stream, { mimeType: kind, audioBitsPerSecond: 48_000 });
    const chunks: Blob[] = [];
    const began = performance.now();
    let seconds = 0;
    const lock = await (navigator as any).wakeLock?.request("screen").catch(() => null);
    const quiet = listen(stream, (level) => button.current?.style.setProperty("--level", level.toFixed(3)));
    const timer = setInterval(() => {
      seconds = (performance.now() - began) / 1000;
      setPassed(Math.min(most, seconds));
      if (seconds >= most) finish.current?.();
    }, 200);
    recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    // Also reached when a phone call takes the microphone, so nothing said is lost.
    recorder.onstop = () => {
      clearInterval(timer);
      quiet();
      close();
      lock?.release().catch(() => {});
      finish.current = null;
      if (gone.current) return;
      seconds = Math.min(most, (performance.now() - began) / 1000);
      setState("idle");
      setPassed(0);
      if (seconds < 1 || !chunks.length) return setProblem("short");
      onSound({ blob: new Blob(chunks, { type: recorder.mimeType || kind }), seconds: Math.round(seconds) });
    };
    finish.current = () => { if (recorder.state !== "inactive") recorder.stop(); };
    stream.getAudioTracks()[0].onended = () => finish.current?.();
    recorder.start(1000);
    setState("recording");
  }

  const on = state === "recording";
  return (
    <div className="recorder">
      <button
        ref={button} type="button" className="mic" data-on={on || undefined} disabled={disabled || state === "asking"}
        style={{ "--part": passed / most } as React.CSSProperties} onClick={() => (on ? finish.current?.() : start())}
      >
        <Flame />
        <span>{on ? t.voice.stop : again ? t.voice.again : t.voice.record}</span>
      </button>
      <p className="soft" role="timer">{on ? t.voice.left(clock(Math.ceil(most - passed))) : t.voice.upTo(clock(most))}</p>
      <p role="alert">{problem && t.voice[problem]}</p>
    </div>
  );
}

/** Follows how loud the voice is, from 0 to 1. */
function listen(stream: MediaStream, tell: (level: number) => void): () => void {
  try {
    const context = new AudioContext();
    const meter = context.createAnalyser();
    meter.fftSize = 512;
    context.createMediaStreamSource(stream).connect(meter);
    const wave = new Float32Array(meter.fftSize);
    let frame = 0;
    let level = 0;
    const look = () => {
      meter.getFloatTimeDomainData(wave);
      const loud = Math.min(1, Math.sqrt(wave.reduce((sum, v) => sum + v * v, 0) / wave.length) * 6);
      level += (loud - level) * (loud > level ? 0.5 : 0.12);
      tell(level);
      frame = requestAnimationFrame(look);
    };
    look();
    return () => { cancelAnimationFrame(frame); context.close().catch(() => {}); tell(0); };
  } catch {
    return () => {}; // the recording matters more than its picture
  }
}

export function Player({ voice, label }: { voice: string; label: string }) {
  return <audio className="player" controls preload="metadata" src={voice.startsWith("blob:") ? voice : `/voice/${voice}`} aria-label={label} />;
}
