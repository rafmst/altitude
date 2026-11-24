let context: AudioContext | null = null;

/** Call during a user gesture so audio is ready after an asynchronous save. */
export function prepareCompletionSound() {
  try {
    if (!context || context.state === "closed") context = new AudioContext();
    if (context.state === "running") return;
    void context.resume().catch(() => {});
    // Starting a source inside the gesture also unlocks audio in WebKit webviews.
    const source = context.createBufferSource();
    source.buffer = context.createBuffer(1, 1, context.sampleRate);
    source.connect(context.destination);
    source.onended = () => source.disconnect();
    source.start();
  } catch {
    // Audio support is optional; task updates must still work without it.
  }
}

export function playCompletionSound(reverse = false) {
  const audio = context;
  if (!audio || audio.state === "closed") return;
  void playChime(audio, reverse);
}

async function playChime(audio: AudioContext, reverse: boolean) {
  try {
    // Resume may still be pending when a fast save finishes. Wait instead of
    // silently dropping the chime while the context is suspended/interrupted.
    if (audio.state !== "running") await audio.resume();
    if (audio.state !== "running") return;
    const now = audio.currentTime;
    const frequencies = reverse ? [987.77, 659.25] : [659.25, 987.77];
    frequencies.forEach((frequency, index) => {
      const start = now + index * 0.1;
      const note = audio.createOscillator();
      const volume = audio.createGain();
      note.type = "sine";
      note.frequency.setValueAtTime(frequency, start);
      volume.gain.setValueAtTime(0, start);
      volume.gain.linearRampToValueAtTime(0.045, start + 0.015);
      volume.gain.exponentialRampToValueAtTime(0.0001, start + 0.3);
      note.connect(volume);
      volume.connect(audio.destination);
      note.onended = () => {
        note.disconnect();
        volume.disconnect();
      };
      note.start(start);
      note.stop(start + 0.32);
    });
  } catch {
    // A sound failure must never turn a successful save into an error.
  }
}
