import { useEffect, useState } from "react";

/** True on phone-sized screens (the same breakpoint as the phone CSS). */
export function useIsPhone(): boolean {
  const query = "(max-width: 820px)";
  const [phone, setPhone] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const onChange = () => setPhone(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return phone;
}
