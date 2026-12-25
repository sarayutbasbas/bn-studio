import React from "react";

export function useScrollEdges<T extends HTMLElement>() {
  const row = React.useRef<T>(null);
  React.useLayoutEffect(() => {
    const el = row.current;
    const edges = () => {
      const left=el.scrollLeft, remaining=el.scrollWidth-el.clientWidth-left;
      el.toggleAttribute("data-left", left > 2);
      el.toggleAttribute(
        "data-right",
        remaining > 2,
      );
    };
    const observer = new ResizeObserver(edges);
    observer.observe(el);
    el.addEventListener("scroll", edges,{passive:true});
    edges();
    return () => {
      observer.disconnect();
      el.removeEventListener("scroll", edges);
    };
  }, []);
  return row;
}

export function SecondaryTabs({
  children,
  label,
  hidden = false,
  className = "",
}) {
  const row = useScrollEdges<HTMLDivElement>();
  return (
    <div
      hidden={hidden}
      className={"tabs secondaryTabs " + className}
      ref={row}
      role="group"
      aria-label={label}
    >
      {children}
    </div>
  );
}
