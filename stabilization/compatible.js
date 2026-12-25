// Local-only fallback for media the browser or WebCodecs cannot open.
import { orderAVC } from "./raw-order.js";
import createCore from "@ffmpeg/core";
import wasm from "@ffmpeg/core/wasm?url";

self.onmessage = async ({data: {file, encode}}) => {
  try {
    const response = await fetch(wasm);
    if (!response.ok) throw Error();
    const core = await createCore({wasmBinary: await response.arrayBuffer()});
    const ext = file.name.match(/\.([a-z0-9]+)$/i)?.[1] || "bin";
    // Read directly from the selected file rather than duplicating it in WASM.
    const name = "/media/input." + ext;
    core.FS.mkdir("/media");
    core.FS.mount(core.FS.filesystems.WORKERFS,
      {blobs:[{name:"input." + ext, data:file}]}, "/media");
    let last = -1;
    core.setProgress(({progress}) => {
      const percent = Math.floor(100 * progress);
      if (percent > last && percent <= 100) {
        postMessage({percent});
        last = percent;
      }
    });
    const video = encode
      ? ["-c:v","libx264","-preset","ultrafast","-crf","16","-pix_fmt","yuv420p",
         "-vf","pad=ceil(iw/2)*2:ceil(ih/2)*2","-vsync","0"]
      : ["-c:v","copy"];
    const format = /^(264|h264|avc)$/i.test(ext) ? ["-f","h264"]
      : /^(hevc|h265)$/i.test(ext) ? ["-f","hevc"] : [];
    const code = core.exec("-fflags","+genpts",...format,"-i",name,...(format.length && !encode ? ["-avoid_negative_ts","make_zero"] : []),"-map","0:v:0","-map","0:a:0?",
      "-map_metadata","0",...video,"-c:a",encode ? "aac" : "copy","-movflags","use_metadata_tags","output.mp4");
    if (code !== 0) throw Error();
    let bytes = core.FS.readFile("output.mp4");
    if (!encode && format[1] === "h264") bytes = await orderAVC(bytes);
    postMessage({bytes}, [bytes.buffer]);
  } catch {
    postMessage({failed:true});
  }
};
