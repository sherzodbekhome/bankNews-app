import { clsx, type ClassValue } from "clsx";

// Tailwind klasslarini shartli birlashtirish
export function cn(...inputs: ClassValue[]): string {
  return clsx(inputs);
}
