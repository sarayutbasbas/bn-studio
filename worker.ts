import {decodePhoto,proxyEdge} from "./photoMemory";
import { applyPeople } from "./PeopleLayer";
import { decodeFlash, flashSource, unpackLight } from "./FlashLayer";
import { preserve } from "./metadata";
import { frameImage } from "./frames";
import { renderer } from "./engine";
self.onmessage = async ({
  data: { file, a, lut, type, quality, preview, frame, mode },
}) => {
  try {
    if (/\.(arw|nef|cr[23]|dng|raf|rw2)$/i.test(file.name))
      throw Error("ยังไม่รองรับ RAW กรุณาใช้ JPEG หรือ PNG");
    let {img,width,height}=a ? await createImageBitmap(a.expansion ?? file).then(img=>({img,width:img.width,height:img.height})) : await decodePhoto(file,mode);
    if (a) {
      const mobile = /iPhone|iPad|iPod/.test(navigator.userAgent);
      const online = mode==="online" || mode==="quickFlash";
      const k = online ? Math.min(1,(mode==="quickFlash"?1536:2048)/Math.max(width,height)) : preview
        ? Math.min(1, (mode==="flashThumb"?400:(frame?.previewLimit ?? 900)) / Math.max(width, height))
        : mobile
          ? Math.min(
              1,
              Math.sqrt(16000000 / (width * height)),
              8192 / Math.max(width, height),
            )
          : 1;
      if (k < 1) {
        const t = new OffscreenCanvas(
          Math.max(1, Math.round(width * k)),
          Math.max(1, Math.round(height * k)),
        );
        t.getContext("2d")!.drawImage(img, 0, 0, t.width, t.height);
        img.close();
        img = t.transferToImageBitmap();
      }
      if(a.aiFlash && a.aiAmount){
        const result=a.aiFlash.format==="light-rgba" ? unpackLight(a.aiFlash)
          : await decodeFlash(a.aiFlash);
        const mixed=flashSource(img,result,a.aiAmount,a.aiLightOnly,a.aiFlash?.format==="flash-color");
        if("close" in result)result.close();
        img.close();
        img=mixed;
      }
      if(a.peopleRemoval?.patch){
        const edited=applyPeople(img,a.peopleRemoval.patch);
        img.close();
        img=edited;
      }
      let out = new OffscreenCanvas(1, 1);
      const render=renderer(out);
      render(img, a, lut);
      img.close();
      const output = frame ? frameImage(out, frame) : out;
      const encoding=output.convertToBlob({ type, quality });
      render.dispose();
      if(output!==out)out.width=out.height=1;
      const blob=await encoding;
      if (!blob.size) throw Error("ไม่สามารถสร้างไฟล์รูปภาพ");
      postMessage({
        width: output.width,
        height: output.height,
        blob:
          online || preview || frame?.metadata === false
            ? blob
            : await preserve(file, blob, output.width, output.height),
      });
    } else {
      let resize = (n, source = img) => {
        let k = Math.min(1, n / Math.max(width, height));
        let c = new OffscreenCanvas(
          Math.max(1, Math.round(width * k)),
          Math.max(1, Math.round(height * k)),
        );
        let ctx = c.getContext("2d")!;
        ctx.imageSmoothingQuality = mode === "thumbnail" ? "medium" : "high";
        ctx.drawImage(source, 0, 0, c.width, c.height);
        return c;
      };
      const edge=proxyEdge(width*height);
      const proxy =
        mode === "thumbnail" ? null : Math.max(img.width,img.height)<=edge ? img : resize(edge).transferToImageBitmap();
      const small = mode === "open" ? null : resize(260, proxy ?? img);
      if(proxy!==img)img.close();
      const thumb = await small?.convertToBlob({ type: "image/jpeg" });
      self.postMessage(
        { width, height, thumb, proxy },
        { transfer: proxy ? [proxy] : [] },
      );
    }
  } catch (e) {
    postMessage({ error: e.message || "เปิดรูปไม่ได้" });
  }
};
