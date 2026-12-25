import React, { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

type Request = {
  title: string;
  message?: string;
  content?: React.ReactNode;
  action?: string;
  cancel?: string;
  destructive?: boolean;
  value?: string;
  label?: string;
  choices?: (selected: number, select: (i: number) => void) => React.ReactNode;
  albums?: string[];
  album?: string;
};
type Answer = { name: string; album: string };
export function useEditorDialog() {
  const [request, set] = useState<
    (Request & { resolve: (value: Answer | null) => void }) | null
  >(null);
  const ask = (props: Request) =>
    new Promise<Answer | null>((resolve) => set({ ...props, resolve }));
  const dialog =
    request &&
    createPortal(
      <EditorDialog
        {...request}
        finish={(value) => {
          set(null);
          request.resolve(value);
        }}
      />,
      document.body,
    );
  return { ask, dialog };
}
function EditorDialog({
  title,
  message,
  content,
  action = "ยืนยัน",
  cancel = "ยกเลิก",
  destructive = false,
  value,
  label,
  choices,
  albums,
  album,
  finish,
}: Request & { finish: (value: Answer | null) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [name, rename] = useState(value ?? "");
  const [group, choose] = useState(album ?? "");
  const [custom, write] = useState("");
  useLayoutEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const valid =
    (value === undefined || name.trim()) && (group !== "+" || custom.trim());
  return (
    <dialog
      ref={ref}
      className="editorDialog"
      aria-labelledby="dialogTitle"
      onCancel={(e) => {
        e.preventDefault();
        finish(null);
      }}
      onClick={(e) => {
        if (e.target === ref.current) finish(null);
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (valid)
            finish({
              name: name.trim(),
              album: group === "+" ? custom.trim() : group,
            });
        }}
      >
        <h2 id="dialogTitle">{title}</h2>
        {content}
        {message && <p>{message}</p>}
        {choices?.(Number(name), (i) => rename(String(i)))}
        {value !== undefined && (
          <label>
            {label}
            <input
              autoFocus
              value={name}
              maxLength={64}
              onChange={(e) => rename(e.target.value)}
            />
          </label>
        )}
        {albums && (
          <>
            <label>
              อัลบั้ม
              <select value={group} onChange={(e) => choose(e.target.value)}>
                <option value="">พรีเซ็ตของฉัน</option>
                {albums.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
                <option value="+">สร้างอัลบั้มใหม่</option>
              </select>
            </label>
            {group === "+" && (
              <label>
                ชื่ออัลบั้ม
                <input
                  maxLength={40}
                  value={custom}
                  onChange={(e) => write(e.target.value)}
                />
              </label>
            )}
          </>
        )}
        <div>
          {cancel && (
            <button type="button" onClick={() => finish(null)}>
              {cancel}
            </button>
          )}
          <button
            disabled={!valid}
            className={destructive ? "discard" : "blue"}
          >
            {action}
          </button>
        </div>
      </form>
    </dialog>
  );
}
