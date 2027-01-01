import type { Category } from "@/lib/types";

// One small line drawing per category. It draws itself when it appears.
const LINES: Record<Category, string> = {
  food: "M6 3v6a2.500 2.500 0 0 0 5 0V3M8.500 11.500V21M17 21v-7M17 14c-2 0-3-2.200-3-5.500S15.500 3 17 3z",
  drinks: "M5 9h12v6a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5zM17 10.500h1.500a2.500 2.500 0 0 1 0 5H17M9 6V4M13 6V4",
  groceries: "M4 9h16l-1.700 10.500H5.700zM8.500 9 11 3.500M15.500 9 13 3.500",
  travel: "M4 16v-3.500l2-5.500h12l2 5.500V16zM4 12.500h16M6.500 16v2.500M17.500 16v2.500M7.500 14.200h.01M16.500 14.200h.01",
  fuel: "M5 20V5.500A1.500 1.500 0 0 1 6.500 4h6A1.500 1.500 0 0 1 14 5.500V20M3.500 20h12M7.500 8h4M14 11h2a1.500 1.500 0 0 1 1.500 1.500V16a1.500 1.500 0 0 0 3 0V8.500L18 6",
  stay: "M3.500 19v-13M3.500 15h17v4M20.500 15v-2.500a3 3 0 0 0-3-3H11V15M7.200 12.200a1.600 1.600 0 1 0 0-3.200 1.600 1.600 0 0 0 0 3.200z",
  rent: "M4 11.500 12 4l8 7.500M6 10v10h12V10M10 20v-5.500h4V20",
  bills: "M6 3.500h12V20.500l-3-2-3 2-3-2-3 2zM9 8.500h6M9 12.500h6",
  fun: "M4 7.500h16v3a1.800 1.800 0 0 0 0 3.500v3H4v-3a1.800 1.800 0 0 0 0-3.500zM14 7.500v9.500",
  shopping: "M5.500 8h13l1 12h-15zM9 8V7a3 3 0 0 1 6 0v1",
  health: "M12 20S4 15 4 9.300A4.200 4.200 0 0 1 12 7.500a4.200 4.200 0 0 1 8 1.800C20 15 12 20 12 20z",
  gifts: "M4.500 11.500h15V20h-15zM3.500 8h17v3.500h-17zM12 8v12M12 8S10.500 4 8.500 4a2 2 0 0 0 0 4zM12 8s1.500-4 3.500-4a2 2 0 0 1 0 4z",
  work: "M4 8h16v11H4zM9 8V5.500h6V8M4 13h16",
  other: "M12 5v14M5 12h14",
};
export const Mark = ({ c, size = 22 }: { c: Category; size?: number }) => <svg className="mark" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={LINES[c]} pathLength="1" /></svg>;
