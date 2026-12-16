import type { Metadata } from "next";
import { ChannelScreen } from "@/components/admin/channel/channel-screen";

export const metadata: Metadata = { title: "Kanal postlari" };

export default function ChannelPage() {
  return <ChannelScreen />;
}
