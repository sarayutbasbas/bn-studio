import { EncodedPacketSink } from "mediabunny";

// Some WebKit decoders reject the High 10/4:2:2 profile string at
// configuration time but read the actual profile from the original avcC.
// Keep the SPS/PPS and packets intact. Verify a real picture before using
// the alternative decoder configuration on this track alone.
export async function prepareVideo(track) {
  if (await track.canDecode()) return true;
  if (typeof VideoDecoder === "undefined") return false;
  let decoder, timer;
  try {
    const config = await track.getDecoderConfig();
    if (!config?.description || !/^avc1\.(6e|7a)[0-9a-f]{4}$/i.test(config.codec))
      return false;
    const candidate = { ...config, codec: "avc1.6400" + config.codec.slice(-2) };
    if (!(await VideoDecoder.isConfigSupported(candidate)).supported) return false;
    const packet = await new EncodedPacketSink(track).getFirstPacket();
    if (packet?.type !== "key") return false;
    let decoded = false;
    decoder = new VideoDecoder({
      output(frame) {
        decoded = frame.codedWidth > 0 && frame.codedHeight > 0;
        frame.close();
      },
      error() { decoded = false; },
    });
    decoder.configure(candidate);
    decoder.decode(packet.toEncodedVideoChunk());
    await Promise.race([
      decoder.flush(),
      new Promise(resolve => { timer = setTimeout(resolve, 2000); }),
    ]);
    if (!decoded) return false;
    track.getDecoderConfig = async () => ({ ...candidate });
    track.canDecode = async () => true;
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
    if (decoder && decoder.state !== "closed") decoder.close();
  }
}
