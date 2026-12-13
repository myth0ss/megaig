let source;
let reader;
let portraitPreview = false;

self.onmessage = async ({ data }) => {
  if (data === "stop") {
    source?.stop();
    void reader?.cancel().catch(() => {});
    self.close();
    return;
  }

  portraitPreview = data.portraitPreview;
  if (!data.track) return;
  source = data.track;
  const canvas = data.canvas;
  try {
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("Could not open a video canvas.");
    reader = new MediaStreamTrackProcessor({ track: source, maxBufferSize: 1 }).readable.getReader();
    self.postMessage("started");
    let rendered = false;
    while (true) {
      const { value: frame, done } = await reader.read();
      if (done) break;
      try {
        const scale = Math.min(1, 720 / Math.max(frame.displayWidth, frame.displayHeight));
        const drawWidth = Math.max(1, Math.round(frame.displayWidth * scale));
        const drawHeight = Math.max(1, Math.round(frame.displayHeight * scale));
        // Some iPhones hand the portrait self-view a sideways sensor frame without rotation metadata.
        const needsRotation = portraitPreview && !frame.rotation && drawWidth > drawHeight;
        const width = needsRotation ? drawHeight : drawWidth;
        const height = needsRotation ? drawWidth : drawHeight;
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
        }
        if (needsRotation) context.setTransform(0, 1, -1, 0, width, 0);
        else context.resetTransform();
        context.drawImage(frame, 0, 0, drawWidth, drawHeight);
        if (!rendered) {
          rendered = true;
          self.postMessage("rendering");
        }
      } finally {
        frame.close();
      }
    }
  } catch {
    self.postMessage("unavailable");
  } finally {
    source?.stop();
    self.close();
  }
};

self.postMessage(typeof MediaStreamTrackProcessor === "function" ? "ready" : "unavailable");
