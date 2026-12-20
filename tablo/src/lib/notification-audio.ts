// One browser audio context survives workspace route/component remounts.
let context: AudioContext | undefined;
const ringtones = new Map<string, Promise<AudioBuffer>>();
let playingRingtone: AudioBufferSourceNode | undefined;
let playingSound: string | undefined;
let playbackGeneration = 0;
const ringtoneUrls: Record<string, string> = {
  chime: "/audio/order-ringtone-v1.mp3",
  "school-bell": "/audio/school-bell-v1.mp3",
};
const listeners = new Set<() => void>();
const publish = () => listeners.forEach((listener) => listener());

export const notificationAudioState = () => context?.state ?? "inactive";
export function stopNotificationAudio() {
  playbackGeneration++;
  const source = playingRingtone;
  playingRingtone = undefined;
  playingSound = undefined;
  source?.stop();
}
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

export async function playNotificationAudio(sound: string, volume: number) {
  if (!context || context.state !== "running" || volume <= 0) return false;
  if (playingRingtone && playingSound !== sound) stopNotificationAudio();
  const ringtoneUrl = ringtoneUrls[sound];
  if (ringtoneUrl) {
    const audio = context;
    const generation = playbackGeneration;
    if (playingRingtone) return true;
    const ringtone =
      ringtones.get(sound) ??
      fetch(ringtoneUrl)
        .then(async (response) => {
          if (!response.ok)
            throw new Error("The notification sound could not load. Please try again.");
          return audio.decodeAudioData(await response.arrayBuffer());
        })
        .catch((error) => {
          ringtones.delete(sound);
          throw error;
        });
    ringtones.set(sound, ringtone);
    const buffer = await ringtone;
    if (generation !== playbackGeneration || audio !== context || audio.state !== "running")
      return false;
    if (playingRingtone) return true;
    const source = audio.createBufferSource();
    const gain = audio.createGain();
    source.buffer = buffer;
    gain.gain.setValueAtTime(Math.min(100, Math.max(0, volume)) / 100, audio.currentTime);
    source.connect(gain);
    gain.connect(audio.destination);
    playingRingtone = source;
    playingSound = sound;
    source.onended = () => {
      if (playingRingtone === source) {
        playingRingtone = undefined;
        playingSound = undefined;
      }
      source.disconnect();
      gain.disconnect();
    };
    try {
      source.start();
    } catch (error) {
      playingRingtone = undefined;
      source.disconnect();
      gain.disconnect();
      throw error;
    }
    return true;
  }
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
