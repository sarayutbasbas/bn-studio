import { encode } from "./videoExport";
declare const __STUDIO_VERSION__: string;
type Job = Parameters<typeof encode>;
type Result = Awaited<ReturnType<typeof encode>>;
const chunk = 256 * 1024;
const limit = 4 * 1024 * 1024;
export const normalizeCode = (s: string) =>
  s.toUpperCase().replace(/[\s-]/g, "");
export const validCode = (s: string) =>
  /^[A-HJ-NP-Z2-9]{16}$/.test(normalizeCode(s));

export function renderLink(
  signal: AbortSignal,
  status: (label: string) => void,
  hostCode: (s: string) => void,
  job?: Job,
  code = "",
) {
  return new Promise<Result | void>((resolve, reject) => {
    signal.throwIfAborted();
    const started = performance.now();
    const socket = new WebSocket(
      (location.protocol === "https:" ? "wss://" : "ws://") +
        (location.hostname === "bn-studio-three.vercel.app" ? "studio-bn-dev.basnana.com" : location.host) +
        "/api/render-link",
    );
    socket.binaryType = "blob";
    const controller = new AbortController();
    let done = false,
      paired = false,
      processing = false,
      sent = 0,
      ack = 0,
      received = 0,
      total = 0,
      header;
    const chunks: Blob[] = [];
    const stop = (err?: Error, result?: Result) => {
      if (done) return;
      done = true;
      controller.abort();
      signal.removeEventListener("abort", abort);
      socket.close();
      chunks.length = 0;
      if (err) reject(err);
      else resolve(result);
    };
    const abort = () => stop(new DOMException("Cancelled", "AbortError"));
    signal.addEventListener("abort", abort, { once: true });
    const send = (data: unknown) => socket.send(JSON.stringify(data));
    socket.onopen = () => socket.send(job ? normalizeCode(code) : "host");
    socket.onclose = () =>
      stop(
        Error(
          paired
            ? "การเชื่อมต่อ Mac ขาด กรุณาจับคู่ใหม่"
            : job
              ? "รหัสไม่ถูกต้องหรือหมดอายุ"
              : "รหัสหมดอายุ กรุณาสร้างรหัสใหม่",
        ),
      );
    socket.onerror = () => stop(Error("เชื่อมต่อบริการ Mac ไม่ได้"));
    async function transfer(file: File, data: unknown, lut?: Uint8Array) {
      const meta = new Blob([JSON.stringify(data)]);
      if (meta.size > 32 * 1024 * 1024) throw Error("ข้อมูลการแก้ไขใหญ่เกินไป");
      const payload = new Blob([meta, ...(lut ? [lut as BlobPart] : []), file]);
      send({
        size: payload.size,
        meta: meta.size,
        lut: lut?.length || 0,
        type: file.type,
        modified: file.lastModified,
      });
      while (sent < payload.size) {
        if (sent - ack >= limit || socket.bufferedAmount > limit) {
          await new Promise((r) => setTimeout(r, 10));
          controller.signal.throwIfAborted();
          continue;
        }
        controller.signal.throwIfAborted();
        const part = payload.slice(sent, sent + chunk);
        socket.send(part);
        sent += part.size;
        const percent = Math.floor((sent * 100) / payload.size);
        if (job) job[8](Math.floor(percent * 0.2));
        else status("กำลังส่งกลับ " + percent + "%");
      }
    }
    async function message(event: MessageEvent) {
      if (done) return;
      const payload = event.data;
      if (!paired) {
        if (payload === "paired") {
          paired = true;
          hostCode("");
          send({ version: __STUDIO_VERSION__ });
          return;
        }
        if (!job && validCode(payload)) {
          hostCode(payload);
          status("พร้อมรับงาน · รหัสใช้ได้ครั้งเดียวภายใน 10 นาที");
          return;
        }
        throw Error("จับคู่ไม่สำเร็จ");
      }
      if (typeof payload === "string") {
        const msg = JSON.parse(payload);
        if (msg.error) throw Error(String(msg.error).slice(0, 200));
        if (msg.version) {
          if (msg.version !== __STUDIO_VERSION__)
            throw Error("เวอร์ชันต่างกัน กรุณาโหลด StudioBN ใหม่ทั้งสองเครื่อง");
          if (job && !sent) {
            status("กำลังส่งวิดีโอไป Mac");
            const [
              file,
              grade,
              w,
              h,
              size,
              rate,
              webm,
              ,
              ,
              keep,
              ,
              fps,
              border,
              smart,
              auto,
              hevc,
            ] = job;
            const { cube, ...rest } = grade;
            await transfer(
              file,
              {
                grade: {
                  ...rest,
                  cube: cube ? { ...cube, data: undefined } : undefined,
                },
                w,
                h,
                size,
                rate,
                webm,
                keep,
                fps,
                border,
                smart,
                auto,
                hevc,
              },
              cube?.data,
            );
          }
        } else if (msg.ack !== undefined) {
          ack = Math.min(sent, msg.ack);
        } else if (msg.progress !== undefined && job) {
          status("กำลังส่งออกบน Mac");
          job[8](20 + Math.floor(msg.progress * 0.6));
        } else if (msg.done && !job && processing) {
          stop();
        } else if (
          !header &&
          Number.isSafeInteger(msg.size) &&
          msg.size > 0 &&
          msg.size <= 8 * 1024 ** 3 &&
          Number.isInteger(msg.meta) &&
          msg.meta > 0 &&
          msg.meta <= 32 * 1024 ** 2 &&
          Number.isInteger(msg.lut) &&
          msg.lut >= 0 &&
          msg.lut <= 100 * 1024 ** 2 &&
          msg.meta + msg.lut < msg.size
        ) {
          header = msg;
          total = msg.size;
          if (job) status("กำลังรับไฟล์จาก Mac");
        } else throw Error("ข้อมูลการส่งออกไม่ถูกต้อง");
        return;
      }
      if (
        !header ||
        processing ||
        !payload.size ||
        received + payload.size > total
      )
        throw Error("ขนาดไฟล์ไม่ถูกต้อง");
      chunks.push(payload);
      received += payload.size;
      send({ ack: received });
      if (job) job[8](80 + Math.floor((received / total) * 20));
      else status("กำลังรับคลิป " + Math.floor((received / total) * 100) + "%");
      if (received !== total) return;
      processing = true;
      const blob = new Blob(chunks);
      chunks.length = 0;
      const { meta, lut, type, modified } = header;
      const data = JSON.parse(await blob.slice(0, meta).text());
      const file = new File(
        [blob.slice(meta + lut)],
        (job ? "StudioBN-" + Date.now() : "source") +
          (type === "video/webm"
            ? ".webm"
            : type === "video/quicktime"
              ? ".mov"
              : ".mp4"),
        { type, lastModified: modified },
      );
      if (job) {
        if (!data.frames || !data.duration || !data.stats)
          throw Error("ผลการส่งออกไม่สมบูรณ์");
        data.stats.remoteTotal = performance.now() - started;
        data.stats.path = "Mac · " + data.stats.path;
        send({ done: true });
        stop(undefined, { ...data, file });
        return;
      }
      if (lut)
        data.grade.cube.data = new Uint8Array(
          await blob.slice(meta, meta + lut).arrayBuffer(),
        );
      const {
        grade,
        w,
        h,
        size,
        rate,
        webm,
        keep,
        fps,
        border,
        smart,
        auto,
        hevc,
      } = data;
      if (
        ![w, h, ...size].every(
          (n) => Number.isInteger(n) && n > 0 && n <= 8192,
        ) ||
        w * h > 34000000 ||
        !Number.isFinite(rate) ||
        rate <= 0 ||
        rate > 500
      )
        throw Error("ขนาดวิดีโอหรือบิตเรตไม่รองรับ");
      const update = (progress: number) => {
        if (done) return;
        status("กำลังส่งออก " + progress + "%");
        send({ progress });
      };
      update(0);
      const { file: out, ...info } = await encode(
        file,
        grade,
        w,
        h,
        size,
        rate,
        webm,
        controller.signal,
        update,
        keep,
        undefined,
        fps ?? undefined,
        border,
        smart,
        auto,
        hevc,
      );
      await transfer(out, info);
    }
    socket.onmessage = (e) =>
      void message(e).catch((error) => {
        if (!done && socket.readyState === WebSocket.OPEN)
          send({ error: error.message });
        stop(error);
      });
  });
}
