import { useEffect, useState } from "react";

/** The size of the window, which changes as it is resized. */
export function useWindowSize(): { width: number; height: number } {
  const [size, setSize] = useState(() => ({
    width: globalThis.innerWidth,
    height: globalThis.innerHeight,
  }));
  useEffect(() => {
    function onResize() {
      setSize({
        width: globalThis.innerWidth,
        height: globalThis.innerHeight,
      });
    }
    globalThis.addEventListener("resize", onResize);
    return () => {
      globalThis.removeEventListener("resize", onResize);
    };
  }, []);

  return size;
}
