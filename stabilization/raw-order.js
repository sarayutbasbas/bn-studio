import { Input, BlobSource, ALL_FORMATS, EncodedPacketSink, Output,
  BufferTarget, Mp4OutputFormat, EncodedVideoPacketSource } from "mediabunny";

// Raw AVC has decode order but no container presentation timestamps.
// Recover the display permutation without re-encoding any picture.
export async function orderAVC(bytes) {
  const input = new Input({formats: ALL_FORMATS, source: new BlobSource(new Blob([bytes]))});
  const positions = [];
  let failure, decoder;
  try {
    const track = await input.getPrimaryVideoTrack();
    const config = await track.getDecoderConfig();
    // Baseline AVC cannot contain B-slices, so decode order already matches.
    if (/^avc[13]\.42/i.test(config.codec)) return bytes;
    const sink = new EncodedPacketSink(track);
    let count = 0, shown = 0, duration = 0;
    decoder = new VideoDecoder({
      output(frame) {
        positions[frame.timestamp] = shown++;
        frame.close();
      },
      error(error) { failure = error; },
    });
    decoder.configure(config);
    for await (const packet of sink.packets()) {
      if (failure) throw failure;
      duration += packet.duration;
      decoder.decode(new EncodedVideoChunk({
        type: packet.type, timestamp: count++, data: packet.data,
      }));
      if (decoder.decodeQueueSize > 16)
        await new Promise(resolve => decoder.addEventListener("dequeue", resolve, {once:true}));
    }
    await decoder.flush();
    if (failure || !count || count !== shown || positions.length !== count || !duration)
      throw Error("Incomplete AVC stream");
    if (positions.every((value, i) => value === i)) return bytes;
    const target = new BufferTarget();
    const output = new Output({format:new Mp4OutputFormat(), target});
    const video = new EncodedVideoPacketSource("avc");
    output.addVideoTrack(video, {frameRate: count / duration});
    await output.start();
    let i = 0;
    for await (const packet of sink.packets()) {
      const timestamp = positions[i] * duration / count;
      await video.add(packet.clone({timestamp, duration:duration/count}),
        i++ ? undefined : {decoderConfig:config});
    }
    video.close();
    await output.finalize();
    return new Uint8Array(target.buffer);
  } finally {
    if (decoder && decoder.state !== "closed") decoder.close();
    input.dispose();
  }
}
