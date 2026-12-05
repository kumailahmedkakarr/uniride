import { useCallback, useState } from "react";
import { FlatList, Pressable, RefreshControl, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { supabase } from "@/lib/supabase";
import { dateTime, humanize, pkr } from "@/lib/format";
import { C, Card, P } from "@/components/ui";

type B = { request_id: string; request_status: string; ride_id: string; ride_status: string; departure_at: string; pickup_name: string; dropoff_name: string; provider_name: string; quoted_contribution: number; trip_status: string | null };

export default function Bookings() {
  const [rows, setRows] = useState<B[]>([]);
  const [loading, setLoading] = useState(false);
  const load = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase.rpc("get_my_bookings");
    setRows((data ?? []) as B[]);
    setLoading(false);
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  return (
    <FlatList data={rows} keyExtractor={(b) => b.request_id} contentContainerStyle={{ padding: 16, gap: 10 }}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
      ListEmptyComponent={<P muted style={{ textAlign: "center", marginTop: 40 }}>No rides yet. Request one from “Ride now”.</P>}
      renderItem={({ item: b }) => {
        const live = b.ride_status === "in_progress" && (b.trip_status === "confirmed" || b.trip_status === "picked_up");
        return (
          <Pressable onPress={() => router.push(`/ride/${b.ride_id}`)}>
            <Card style={live ? { borderColor: C.green, borderWidth: 2 } : undefined}>
              <Text style={{ fontWeight: "700", color: C.ink }}>{b.pickup_name} → {b.dropoff_name}</Text>
              <P muted>{dateTime(b.departure_at)} · {b.provider_name}</P>
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <Text style={{ color: live ? C.green : C.muted, fontWeight: "600" }}>{live ? "In progress — tap to track" : humanize(b.trip_status ?? b.request_status)}</Text>
                <Text style={{ fontWeight: "700" }}>{pkr(b.quoted_contribution)}</Text>
              </View>
            </Card>
          </Pressable>
        );
      }} />
  );
}
