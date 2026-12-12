export function readVoiceDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Could not read this voice message."));
    };
    reader.onerror = () => reject(new Error("Could not read this voice message."));
    reader.onabort = () => reject(new Error("Reading the voice message was interrupted."));
    reader.readAsDataURL(blob);
  });
}
