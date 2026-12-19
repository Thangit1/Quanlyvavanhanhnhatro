"use client";

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
} from "react";

/** Native selection with a wrapping, non-interactive copy of its selected label. */
export const RoomSelect = forwardRef<
  HTMLSelectElement,
  ComponentPropsWithoutRef<"select">
>(function RoomSelect({ className, children, onChange, style, ...props }, ref) {
  const select = useRef<HTMLSelectElement>(null);
  const [selectedText, setSelectedText] = useState("");
  useImperativeHandle(ref, () => select.current!, []);

  useLayoutEffect(() => {
    setSelectedText(select.current?.selectedOptions[0]?.textContent ?? "");
  }, [children, props.value, props.defaultValue]);

  useEffect(() => {
    const form = select.current?.form;
    const reset = () => {
      queueMicrotask(() => {
        setSelectedText(select.current?.selectedOptions[0]?.textContent ?? "");
      });
    };
    form?.addEventListener("reset", reset);
    return () => form?.removeEventListener("reset", reset);
  }, []);

  return (
    <span className="relative grid min-w-0 max-w-full">
      <select
        {...props}
        ref={select}
        className={`${className ?? ""} col-start-1 row-start-1 min-w-0 max-w-full [&_option]:[-webkit-text-fill-color:currentColor]`}
        style={{ ...style, WebkitTextFillColor: "transparent" }}
        onChange={(event) => {
          setSelectedText(
            event.currentTarget.selectedOptions[0]?.textContent ?? "",
          );
          onChange?.(event);
        }}
      >
        {children}
      </select>
      <span
        aria-hidden="true"
        className="pointer-events-none z-10 col-start-1 row-start-1 mt-1 min-h-11 min-w-0 self-center py-2 pr-9 pl-3 text-sm whitespace-normal break-words"
        style={props.disabled ? { color: "GrayText" } : undefined}
      >
        {selectedText || "\u00a0"}
      </span>
    </span>
  );
});
