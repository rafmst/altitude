let context: AudioContext | null = null;
export function prepareWelcomeSound() {
  try {
    context ??= new AudioContext();
    void context.resume();
  } catch {}
}
export function playWelcomeSound() {
  if (!context || context.state !== "running") return;
  const now = context.currentTime;
  [523.25, 659.25, 783.99, 1046.5].forEach((frequency, index) => {
    const note = context!.createOscillator();
    const volume = context!.createGain();
    note.type = "sine";
    note.frequency.setValueAtTime(frequency * 0.98, now + index * 0.13);
    note.frequency.exponentialRampToValueAtTime(
      frequency,
      now + index * 0.13 + 0.09,
    );
    volume.gain.setValueAtTime(0, now + index * 0.13);
    volume.gain.linearRampToValueAtTime(0.045, now + index * 0.13 + 0.025);
    volume.gain.exponentialRampToValueAtTime(0.0001, now + index * 0.13 + 0.6);
    note.connect(volume);
    volume.connect(context!.destination);
    note.start(now + index * 0.13);
    note.stop(now + index * 0.13 + 0.65);
  });
}
