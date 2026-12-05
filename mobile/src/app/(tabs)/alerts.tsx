import { useCallback, useEffect, useState } from "react";
import { FlatList, Pressable, RefreshControl, Text } from "react-native";
import { router } from "expo-router";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import { dateTime } from "@/lib/format";
import { Btn, C, Card, P } from "@/components/ui";

type N = { id: string; title: string; body: string; data: { ride_id?: string }; read_at: string | null; created_at: string };

export default function Alerts() {
  const { session } = useAuth();
  const [rows, setRows] = useState<N[]>([]);
  const load = useCallback(async () => {
    if (!session) return;
    const { data } = await supabase.from("notifications").select("id, title, body, data, read_at, created_at").eq("user_id", session.user.id).order("created_at", { ascending: false }).limit(100);
    setRows((data ?? []) as N[]);
  }, [session]);
  useEffect(() => {
    load();
    if (!session) return;
    const ch = supabase.channel("my-notifs").on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${session.user.id}` }, load).subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [load, session]);
  return (
    <FlatList data={rows} keyExtractor={(n) => n.id} contentContainerStyle={{ padding: 16, gap: 10 }}
      refreshControl={<RefreshControl refreshing={false} onRefresh={load} />}
      ListHeaderComponent={rows.some((r) => !r.read_at) ? <Btn title="Mark all read" variant="outline" onPress={async () => {
        await supabase.from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null).eq("user_id", session!.user.id); load();
      }} /> : undefined}
      ListEmptyComponent={<P muted style={{ textAlign: "center", marginTop: 40 }}>No notifications.</P>}
      renderItem={({ item: n }) => (
        <Pressable onPress={async () => {
          if (!n.read_at) await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", n.id);
          if (n.data?.ride_id) router.push(`/ride/${n.data.ride_id}`); else load();
        }}>
          <Card style={!n.read_at ? { borderColor: C.green } : undefined}>
            <Text style={{ fontWeight: n.read_at ? "500" : "800", color: C.ink }}>{n.title}</Text>
            <P>{n.body}</P>
            <P muted>{dateTime(n.created_at)}</P>
          </Card>
        </Pressable>
      )} />
  );
}
