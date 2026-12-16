import type { Metadata } from "next";
import { BroadcastScreen } from "@/components/admin/broadcast/broadcast-screen";

export const metadata: Metadata = { title: "Xabar yuborish" };

export default function BroadcastPage() {
  return <BroadcastScreen />;
}
