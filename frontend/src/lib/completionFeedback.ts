/** Give the completion splash time to register before saving and reordering. */
export const completionFeedbackDuration = 650;

export function waitForCompletionFeedback(
  signal: AbortSignal,
): Promise<boolean> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve(false);
      return;
    }
    const cancel = () => {
      clearTimeout(timer);
      resolve(false);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", cancel);
      resolve(true);
    }, completionFeedbackDuration);
    signal.addEventListener("abort", cancel, { once: true });
  });
}
