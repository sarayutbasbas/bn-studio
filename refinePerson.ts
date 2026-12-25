export async function refinePerson(image, mask, signal) {
  const { FilesetResolver, PoseLandmarker } =
    await import("@mediapipe/tasks-vision");
  const wasm = await FilesetResolver.forVisionTasks("/vision");
  signal.throwIfAborted();
  const pose = await PoseLandmarker.createFromOptions(wasm, {
    baseOptions: { modelAssetPath: "/pose.task" },
    numPoses: 4,
    outputSegmentationMasks: true,
    minPoseDetectionConfidence: 0.35,
    minPosePresenceConfidence: 0.35,
  });
  try {
    signal.throwIfAborted();
    const frame = document.createElement("canvas");
    const scale = Math.min(1, 960 / Math.max(image.width, image.height));
    frame.width = Math.max(4, Math.round((image.width * scale) / 4) * 4);
    frame.height = Math.round(image.height * scale);
    frame.getContext("2d")!.drawImage(image, 0, 0, frame.width, frame.height);
    const { alpha, w, h } = mask;
    const scores = new Float32Array(alpha.length);
    pose.detect(frame, (result) => {
      for (const layer of result.segmentationMasks ?? []) {
        const values = layer.getAsFloat32Array();
        for (let i = 0; i < alpha.length; i++) {
          const offset =
            Math.floor(((Math.floor(i / w) + 0.5) * layer.height) / h) *
              layer.width +
            Math.floor((((i % w) + 0.5) * layer.width) / w);
          scores[i] = Math.max(scores[i], values[offset]);
        }
      }
    });
    let overlap = 0,
      total = 0;
    for (let i = 0; i < alpha.length; i++) {
      total += alpha[i];
      overlap += alpha[i] * scores[i];
    }
    if (overlap > total * 0.5) {
      for (let i = 0; i < alpha.length; i++)
        alpha[i] *= Math.max(0, Math.min(1, (scores[i] - 0.08) / 0.5));
    }
  } finally {
    pose.close();
  }
}
