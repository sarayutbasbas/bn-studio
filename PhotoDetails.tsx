import React, { useEffect, useState } from "react";
import { parse } from "exifr";

function timestamp(ms: number) {
  return ms && Number.isFinite(ms)
    ? new Date(ms).toLocaleString("th-TH-u-ca-gregory", {
        dateStyle: "medium",
        timeStyle: "medium",
      })
    : "ไม่ระบุ";
}

export function PhotoDetails({
  file,
  pic,
  width,
  height,
  videoDuration,
}: {
  file: File;
  videoDuration?: number;
  pic: { width: number; height: number; id: string; duration?: number };
  width: number;
  height: number;
}) {
  const [tags, setTags] = useState<Record<string, any>>(null);
  const video = videoDuration !== undefined;
  useEffect(() => {
    let active = true;
    if (video) {
      let input;
      (async () => {
        const { Input, BlobSource, ALL_FORMATS } = await import("mediabunny");
        if (!active) return;
        input = new Input({
          source: new BlobSource(file),
          formats: ALL_FORMATS,
        });
        const [v, a, meta] = await Promise.all([
          input.getPrimaryVideoTrack(),
          input.getPrimaryAudioTrack(),
          input.getMetadataTags().catch(() => ({})),
        ]);
        const stats = await v.computePacketStats(120).catch(() => null);
        const raw = meta.raw ?? {};
        const info = {
          codec: await v.getCodec(),
          audio: a ? await a.getCodec() : "ไม่มีแทร็กเสียง",
          fps: stats?.averagePacketRate
            ? Number(stats.averagePacketRate.toFixed(2)) + " fps"
            : null,
          created: meta.creationTime
            ? timestamp(meta.creationTime.getTime())
            : null,
          Make: raw["com.apple.quicktime.make"],
          Model: raw["com.apple.quicktime.model"],
          Software: raw["com.apple.quicktime.software"] ?? meta.encoder,
          location: raw["com.apple.quicktime.location.ISO6709"],
        };
        if (active) setTags(info);
      })()
        .catch(() => {
          if (active) setTags({});
        })
        .finally(() => input?.dispose());
      return () => {
        active = false;
        input?.dispose();
      };
    }
    parse(file, { gps: true, reviveValues: false })
      .catch(() => null)
      .then((data) => {
        if (active) setTags(data || {});
      });
    return () => {
      active = false;
    };
  }, [file, video]);

  const reduced = width < pic.width || height < pic.height;
  const { name, type, size } = file;
  const t = tags || {};
  const camera = [t.Make, t.Model].filter(Boolean).join(" ");
  const gps =
    Number.isFinite(t.latitude) && Number.isFinite(t.longitude)
      ? [t.latitude, t.longitude].map((n) => n.toFixed(6)).join(", ")
      : "";
  const date = (v: unknown) =>
    typeof v === "string"
      ? v.replace(/^(\d{4}):(\d\d):(\d\d)/, "$3/$2/$1")
      : "";
  const exposure = t.ExposureTime;
  const settings = [
    t.FNumber && "ƒ/" + t.FNumber,
    exposure > 0 &&
      (exposure < 1 ? "1/" + Math.round(1 / exposure) : exposure) + " s",
    t.ISO && "ISO " + t.ISO,
    t.FocalLength && t.FocalLength + " mm",
  ]
    .filter(Boolean)
    .join(" · ");
  const groups: ReadonlyArray<
    readonly [string, ReadonlyArray<readonly [string, any]>]
  > = [
    [
      "ไฟล์ในคลัง",
      [
        ["ชื่อไฟล์", name],
        ["ประเภทไฟล์", type],
        ["ขนาดไฟล์", size.toLocaleString("en-US") + " ไบต์"],
        ["ต้นฉบับ", `${pic.width} × ${pic.height} px`],
        ["พรีวิวก่อนครอป", `${width} × ${height} px`],
      ],
    ],
    video
      ? [
          "ข้อมูลวิดีโอ",
          [
            ["ความยาวต้นฉบับ", pic.duration?.toFixed(2) + " วินาที"],
            ["ความยาวหลังตัด", videoDuration.toFixed(2) + " วินาที"],
            ["เฟรมเรตเฉลี่ยช่วงต้น", t.fps],
            ["โคเดกวิดีโอ", t.codec],
            ["โคเดกเสียง", t.audio],
            ["กล้อง / อุปกรณ์", camera],
            ["วันที่สร้าง", t.created],
            ["พิกัด GPS", t.location],
            ["ซอฟต์แวร์", t.Software],
          ],
        ]
      : [
          "แหล่งที่มาและการถ่ายภาพ",
          [
            ["กล้อง / อุปกรณ์", camera],
            [
              "วันที่ถ่าย",
              [date(t.DateTimeOriginal), t.OffsetTimeOriginal]
                .filter(Boolean)
                .join(" "),
            ],
            ["พิกัด GPS", gps],
            ["เลนส์", t.LensModel],
            ["ค่าถ่ายภาพ", settings],
            ["ซอฟต์แวร์", t.Software],
            ["สร้างภาพ (EXIF)", date(t.CreateDate)],
          ],
        ],
    [
      "ข้อมูลในเครื่อง",
      [
        ["ที่จัดเก็บ", "คลัง StudioBN ในเบราว์เซอร์นี้"],
        ["แก้ไขไฟล์ล่าสุด", timestamp(file.lastModified)],
        ["นำเข้า", timestamp(Number(pic.id.split("-")[0]))],
      ],
    ],
  ] as const;
  return (
    <div className="photoDetails" tabIndex={0}>
      {groups.map(([title, rows], i) => (
        <React.Fragment key={title}>
          <h3>{title}</h3>
          <dl>
            {rows.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>
                  {value
                    ? String(value)
                    : i === 1 && !tags
                      ? "กำลังอ่าน…"
                      : "ไม่ระบุ"}
                </dd>
              </div>
            ))}
          </dl>
          {i === 0 && (
            <p>
              เก็บไฟล์นำเข้าเต็มขนาด
              {reduced
                ? " แต่ย่อพรีวิวเพื่อให้ปรับแต่งได้เร็วขึ้น เมื่อซูมจึงอาจเห็นรายละเอียดน้อยลง"
                : " พรีวิวมีความละเอียดเท่าต้นฉบับ"}
            </p>
          )}
        </React.Fragment>
      ))}
      <p>
        {video ? "ข้อมูลวิดีโอมาจากไฟล์ต้นฉบับ" : "ข้อมูลการถ่ายภาพมาจาก EXIF ในไฟล์"}{" "}
        เบราว์เซอร์ไม่เปิดเผยที่อยู่ไฟล์ต้นทางแบบเต็ม
      </p>
    </div>
  );
}
