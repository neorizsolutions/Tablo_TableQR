// One browser audio context survives workspace route/component remounts.
let context: AudioContext | undefined;
const listeners = new Set<() => void>();
const publish = () => listeners.forEach((listener) => listener());

export const notificationAudioState = () => context?.state ?? "inactive";
export const subscribeNotificationAudio = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export async function activateNotificationAudio() {
  if (!context || context.state === "closed") {
    context = new AudioContext();
    context.addEventListener("statechange", publish);
  }
  await context.resume();
  publish();
  if (context.state !== "running")
    throw new Error("Click Enable alert sounds to allow browser playback.");
}

export function playNotificationAudio(sound: string, volume: number) {
  if (!context || context.state !== "running" || volume <= 0) return false;
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.frequency.value = sound === "bell" ? 880 : 660;
  gain.gain.setValueAtTime(Math.min(100, volume) / 500, context.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.4);
  oscillator.start();
  oscillator.stop(context.currentTime + 0.4);
  return true;
}
